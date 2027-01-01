// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'node:path'
import type { Board, BoardAnswerImage, BoardHistoryLine, BoardImage, BoardItem, PromptImage } from '@shared/protocol'
import { freshBoard } from '@shared/board/board-defaults'
import { boardStatusAction } from '@shared/board/board-items'
import { numberBoardOutputs } from '@shared/board/board-outputs'
import type { BoardStore } from '../../ports'
import { deleteBoardImages, readBoardImage, writeBoardImages } from '../board-images'
import { changedItems, deletedItems } from './board-item-changes'
import type { Database } from './database'
import { ProjectFolders, type ProjectPathOf } from './project-folders'
import { boardHistoryRow, boardRow, decoded, insertSql, upsertSql, type BoardItemRow } from './rows'
import { isStoredBoard, keepUnreadable, readAs } from './stored-shapes'

const BLOCKED_ACTION = boardStatusAction('blocked')

export class SqliteBoardStore implements BoardStore {
  private readonly folders: ProjectFolders
  private readonly lastSaved = new Map<string, Map<string, BoardItemRow>>()

  public constructor(
    private readonly db: Database,
    private readonly root: string,
    projectPath: ProjectPathOf = () => undefined
  ) {
    this.folders = new ProjectFolders(db, 'boards', ['boards', 'board_items', 'board_history'], projectPath)
  }

  public load(projectId: string): Board {
    this.folders.findAgain(projectId)
    const row = this.db.get<{ data: string }>('SELECT data FROM boards WHERE project_id = ?', projectId)
    if (!row) return freshBoard()
    const board = readAs(row.data, isStoredBoard)
    if (board) return { ...board, topics: board.topics ?? [], items: this.items(projectId) }
    this.setAside(projectId, row.data)
    return freshBoard()
  }

  public save(projectId: string, { items, ...board }: Board): void {
    const row = boardRow(projectId, board)
    const saved = this.lastSaved.get(projectId) ?? this.readItems(projectId).saved
    const [changed, deleted] = [changedItems(projectId, items, saved), deletedItems(items, saved)]
    this.db.transaction(() => {
      this.folders.keep(projectId)
      this.db.run(`${upsertSql('boards', row)} WHERE data IS NOT excluded.data`, ...Object.values(row))
      for (const item of changed) this.db.run(`${upsertSql('board_items', item)}, position = excluded.position`, ...Object.values(item))
      for (const id of deleted) this.db.run('DELETE FROM board_items WHERE project_id = ? AND item_id = ?', projectId, id)
    })
    for (const item of changed) saved.set(item.item_id, item)
    for (const id of deleted) saved.delete(id)
    this.lastSaved.set(projectId, saved)
  }

  public appendHistory(projectId: string, lines: readonly BoardHistoryLine[]): void {
    this.db.transaction(() => {
      this.folders.keep(projectId)
      for (const line of lines) {
        const row = boardHistoryRow(projectId, line)
        this.db.run(insertSql('board_history', row), ...Object.values(row))
      }
    })
  }

  public readHistory(projectId: string, itemId: string, limit = -1): BoardHistoryLine[] {
    const sql = 'SELECT data FROM board_history WHERE project_id = ? AND item_id = ? ORDER BY id DESC LIMIT ?'
    const rows = this.db.all<{ data: string }>(sql, projectId, itemId, limit)
    return rows.flatMap(({ data }) => decoded<BoardHistoryLine>(`history of board item ${itemId}`, data) ?? [])
  }

  public saveImages(projectId: string, itemId: string, images: readonly BoardAnswerImage[]): BoardImage[] {
    this.folders.keep(projectId)
    return writeBoardImages(this.imagePath(projectId, itemId, ''), images)
  }

  public imagePath(projectId: string, itemId: string, file: string): string {
    return join(this.root, this.folders.folder(projectId), 'images', itemId, file)
  }

  public readImage(path: string): PromptImage | undefined {
    return readBoardImage(path)
  }

  public deleteImages(projectId: string, itemId: string, images?: readonly BoardImage[]): void {
    deleteBoardImages(this.imagePath(projectId, itemId, ''), images)
  }

  private items(projectId: string): BoardItem[] {
    const { items, saved } = this.readItems(projectId)
    this.lastSaved.set(projectId, saved)
    return items.map((item) => this.withBlocker(projectId, numberBoardOutputs(item)))
  }

  private readItems(projectId: string): { items: BoardItem[]; saved: Map<string, BoardItemRow> } {
    const items: BoardItem[] = []
    const saved = new Map<string, BoardItemRow>()
    for (const row of this.itemRows(projectId)) {
      const item = decoded<BoardItem>(`board item ${row.item_id}`, row.data)
      if (!item) continue
      items.push(item)
      saved.set(row.item_id, row)
    }
    return { items, saved }
  }

  private withBlocker(projectId: string, item: BoardItem): BoardItem {
    if (item.status !== 'blocked' || item.blockedBy) return item
    return { ...item, blockedBy: this.readHistory(projectId, item.id).find(({ action }) => action === BLOCKED_ACTION)?.actor }
  }

  private itemRows(projectId: string): BoardItemRow[] {
    return this.db.all('SELECT item_id, position, data FROM board_items WHERE project_id = ? ORDER BY position', projectId)
  }

  private setAside(projectId: string, board: string): void {
    this.db.transaction(() => {
      keepUnreadable(this.db, `board ${projectId}`, { board, items: this.itemRows(projectId).map(({ data }) => data) })
      for (const table of ['boards', 'board_items']) this.db.run(`DELETE FROM ${table} WHERE project_id = ?`, projectId)
    })
    this.lastSaved.delete(projectId)
  }
}
