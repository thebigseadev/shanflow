// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardHistoryLine, BoardItem } from '@shared/protocol'
import { boardHistoryRow, boardItemRow, boardRow, projectFolderRow, sessionMapRow, type ProjectFolderKind } from '../rows'
import { isSessionMap, isStoredBoard } from '../stored-shapes'
import type { ImportedRows } from './imported-rows'
import { isRecord, type OldFile, type OldProfile } from './old-profile'

const PROJECT = /^([\w-]+)$/

function projectFolders(old: OldProfile, rows: ImportedRows, kind: ProjectFolderKind): OldFile[] {
  const folders = old.files(old.path(kind), PROJECT)
  for (const { id, path } of folders) {
    rows.insert('project_folders', projectFolderRow(kind, id, old.text(`${path}/project-path`), id))
  }
  return folders
}

function importBoard(old: OldProfile, rows: ImportedRows, projectId: string, path: string): void {
  const board = old.json(path)
  if (board === undefined) return
  if (!isRecord(board)) return old.skip(path)
  const { items, ...rest } = board
  if (!isStoredBoard(rest) || !Array.isArray(items)) return old.skip(path)
  rows.insert('boards', boardRow(projectId, rest))
  ;(items as BoardItem[]).forEach((item, position) => {
    const row = old.attempt(path, () => boardItemRow(projectId, item, position))
    if (row && !rows.insert('board_items', row)) old.skip(path)
  })
}

export function importBoards(old: OldProfile, rows: ImportedRows): void {
  for (const { id, path } of projectFolders(old, rows, 'boards')) {
    importBoard(old, rows, id, `${path}/board.json`)
    const history = `${path}/history.jsonl`
    for (const line of old.recordLines(history)) {
      if (!rows.insert('board_history', boardHistoryRow(id, JSON.parse(line) as BoardHistoryLine))) old.skip(history)
    }
  }
}

export function importSessionMaps(old: OldProfile, rows: ImportedRows): void {
  for (const { id, path } of projectFolders(old, rows, 'session-maps')) {
    const file = `${path}/map.json`
    const map = old.json(file)
    if (map === undefined) continue
    if (isSessionMap(map)) rows.insert('session_maps', sessionMapRow(id, map))
    else old.skip(file)
  }
}
