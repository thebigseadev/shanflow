// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Board, BoardTopic } from '@shared/protocol'
import { boardTopicCount, boardTopicIsOpen, type BoardTopicCount } from '@shared/board/board-read'
import { fold } from '@shared/fold'

export const BOARD_TOPIC_SEARCH_FROM = 9

export interface BoardTopicRow {
  readonly topic: BoardTopic
  readonly count: BoardTopicCount
}

export interface BoardTopicList {
  readonly open: BoardTopicRow[]
  readonly finished: BoardTopicRow[]
}

export function boardTopicList(board: Board, query: string): BoardTopicList {
  const q = fold(query.trim())
  const named = (t: BoardTopic): boolean => fold(t.name).includes(q)
  const described = (t: BoardTopic): boolean => !named(t) && fold(t.description).includes(q)
  const found = [...board.topics.filter(named), ...board.topics.filter(described)]
  const rows = found.map((topic) => ({ topic, count: boardTopicCount(board, topic.id) }))
  return { open: rows.filter((r) => boardTopicIsOpen(r.count)), finished: rows.filter((r) => !boardTopicIsOpen(r.count)) }
}
