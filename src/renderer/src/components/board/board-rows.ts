// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Board, BoardItem, BoardTopic } from '@shared/protocol'
import { boardClosedItems, boardOpenItems, boardTopicCount, boardTopicIsOpen } from '@shared/board/board-read'
import { boardStageGroups, type BoardShape, type BoardStageGroup } from './board-cards'
import { boardFilterHasText, boardFilterOn, boardFilterTopic, filterBoardItems, type BoardFilter } from './board-filter'

export interface BoardRow {
  readonly topic: BoardTopic | null
  readonly groups: BoardStageGroup[]
  readonly size: number
  readonly folded: boolean
}

const boardHasRows = (board: Board): boolean => board.topics.some((t) => boardTopicIsOpen(boardTopicCount(board, t.id)))

function boardRows(board: Board, items: readonly BoardItem[], filter: BoardFilter): BoardRow[] {
  const own = new Map<string | undefined, BoardItem[]>()
  for (const item of items) {
    const row = own.get(item.topicId)
    if (row) row.push(item)
    else own.set(item.topicId, [item])
  }
  const saved = boardFilterHasText(filter) ? [] : (board.foldedRows ?? [])
  const row = (topic: BoardTopic | null): BoardRow => {
    const its = own.get(topic?.id) ?? []
    return { topic, groups: boardStageGroups(board, its), size: its.length, folded: saved.includes(topic?.id ?? null) }
  }
  const filtered = boardFilterOn(board, filter)
  const topics = board.topics.filter((t) => boardTopicIsOpen(boardTopicCount(board, t.id))).map(row)
  return [...topics.filter((r) => r.size > 0 || !filtered), ...(own.has(undefined) ? [row(null)] : [])]
}

export interface BoardShown {
  readonly topic: BoardTopic | undefined
  readonly groups: BoardStageGroup[]
  readonly rows: BoardRow[] | null
  readonly finished: BoardItem[] | null
  readonly closed: number
  readonly filtered: boolean
  readonly allUnfolded: boolean
  readonly bare: boolean
}

export function boardShown(board: Board, shape: BoardShape, filter: BoardFilter): BoardShown {
  const topic = boardFilterTopic(board, filter)
  const open = filterBoardItems(board, boardOpenItems(board), filter)
  const closed = filterBoardItems(board, boardClosedItems(board), filter)
  const filtered = boardFilterOn(board, filter)
  const all = { topic, groups: boardStageGroups(board, open), closed: closed.length, filtered, allUnfolded: boardFilterHasText(filter) }
  if (topic) {
    const finished = closed.filter((i) => i.closed?.kind === 'done')
    return { ...all, rows: null, finished, bare: !open.length && !finished.length }
  }
  const rows = shape === 'columns' && boardHasRows(board) ? boardRows(board, open, filter) : null
  return { ...all, rows, finished: null, bare: filtered && !open.length && !closed.length }
}
