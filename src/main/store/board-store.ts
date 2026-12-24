// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'fs'
import { basename, join } from 'path'
import type { Board, BoardActor, BoardHistoryLine, BoardItem } from '@shared/protocol'
import { freshBoard } from '@shared/board/board-defaults'
import { boardStatusAction } from '@shared/board/board-items'
import { numberBoardOutputs } from '@shared/board/board-outputs'
import type { BoardStore } from '../ports/board-store'
import { appendLines } from '../platform/append-lines'
import { atomicWriteSync, keepCorruptFileAside, loadJsonFileSync } from '../platform/atomic-write'

type StoredBoard = Omit<Board, 'topics'> & Partial<Pick<Board, 'topics'>>

function isBoard(value: unknown): value is StoredBoard {
  if (typeof value !== 'object' || value === null) return false
  const { version, items, stages, types, topics } = value as Partial<Board>
  const lists: unknown[] = [items, stages, types, topics === undefined ? [] : topics]
  return version === 1 && lists.every(Array.isArray)
}

function parseHistoryLine(text: string): BoardHistoryLine | undefined {
  try {
    return JSON.parse(text) as BoardHistoryLine
  } catch {
    return undefined
  }
}

const PROJECT_PATH_FILE = 'project-path'
const BLOCKED_ACTION = boardStatusAction('blocked')

function readProjectPath(folder: string): string | undefined {
  const file = join(folder, PROJECT_PATH_FILE)
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined
}

export class BoardJsonStore implements BoardStore {
  private readonly pathsWritten = new Map<string, string>()

  public constructor(
    private readonly root: string,
    private readonly projectPath: (projectId: string) => string | undefined = () => undefined
  ) {}

  public load(projectId: string): Board {
    const folder = this.folder(projectId)
    if (!existsSync(folder)) this.adoptRemovedProjectFolder(projectId, folder)
    const file = join(folder, 'board.json')
    const loaded = loadJsonFileSync<unknown>(file)
    if (!loaded.present) return freshBoard()
    if (isBoard(loaded.value)) {
      const items = this.withBlockers(projectId, loaded.value.items.map(numberBoardOutputs))
      return { ...loaded.value, topics: loaded.value.topics ?? [], items }
    }
    keepCorruptFileAside(file)
    return freshBoard()
  }

  public save(projectId: string, board: Board): void {
    const folder = this.folder(projectId)
    mkdirSync(folder, { recursive: true })
    atomicWriteSync(join(folder, 'board.json'), JSON.stringify(board))
    const path = this.projectPath(projectId)
    if (path === undefined || this.pathsWritten.get(projectId) === path) return
    if (readProjectPath(folder) !== path) atomicWriteSync(join(folder, PROJECT_PATH_FILE), path)
    this.pathsWritten.set(projectId, path)
  }

  public appendHistory(projectId: string, lines: readonly BoardHistoryLine[]): void {
    const folder = this.folder(projectId)
    mkdirSync(folder, { recursive: true })
    appendLines(join(folder, 'history.jsonl'), lines.map((l) => JSON.stringify(l) + '\n').join(''))
  }

  public readHistory(projectId: string, itemId: string, limit?: number): BoardHistoryLine[] {
    const raw = this.rawHistory(projectId)
    const lines: BoardHistoryLine[] = []
    for (let i = raw.length - 1; i >= 0 && (limit === undefined || lines.length < limit); i--) {
      const line = raw[i]!.includes(itemId) ? parseHistoryLine(raw[i]!) : undefined
      if (line?.itemId === itemId) lines.push(line)
    }
    return lines
  }

  private rawHistory(projectId: string): string[] {
    const file = join(this.folder(projectId), 'history.jsonl')
    return existsSync(file) ? readFileSync(file, 'utf8').split('\n') : []
  }

  private withBlockers(projectId: string, items: BoardItem[]): BoardItem[] {
    const unknown = (item: BoardItem): boolean => item.status === 'blocked' && !item.blockedBy
    if (!items.some(unknown)) return items
    const blockers = new Map<string, BoardActor>()
    for (const raw of this.rawHistory(projectId)) {
      const line = raw.includes(BLOCKED_ACTION) ? parseHistoryLine(raw) : undefined
      if (line?.action === BLOCKED_ACTION) blockers.set(line.itemId, line.actor)
    }
    return items.map((item) => (unknown(item) ? { ...item, blockedBy: blockers.get(item.id) } : item))
  }

  private adoptRemovedProjectFolder(projectId: string, folder: string): void {
    const path = this.projectPath(projectId)
    if (path === undefined || !existsSync(this.root)) return
    const removed = readdirSync(this.root).find((id) => readProjectPath(join(this.root, id)) === path)
    if (removed !== undefined) renameSync(join(this.root, removed), folder)
  }

  private folder(projectId: string): string {
    if (!projectId || basename(projectId) !== projectId) throw new Error(`Not a project id: ${projectId}`)
    return join(this.root, projectId)
  }
}
