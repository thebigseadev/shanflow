// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Board, BoardActor, BoardItem, BoardTopic } from '@shared/protocol'
import { boardItemWaitsForUser, boardOpenItems, boardShownStatus, boardTopicById, type BoardShownStatus } from '@shared/board/board-read'
import { fold } from '@shared/fold'

export interface BoardFilter {
  readonly review: boolean
  readonly status: BoardShownStatus | null
  readonly typeId: string | null
  readonly topicId: string | null
  readonly holder: string | null
  readonly query: string
}

export const NO_BOARD_FILTER: BoardFilter = {
  review: false,
  status: null,
  typeId: null,
  topicId: null,
  holder: null,
  query: ''
}

export const BOARD_USER_KEY = 'user'

export const boardHolderKey = (actor: BoardActor): string => (actor.kind === 'user' ? BOARD_USER_KEY : actor.sessionId)

export const boardFilterTopic = (board: Board, f: BoardFilter): BoardTopic | undefined => boardTopicById(board, f.topicId)

export const boardFilterCount = (board: Board, f: BoardFilter): number =>
  [f.review, f.status, f.typeId, boardFilterTopic(board, f), f.holder].filter(Boolean).length

export const boardFilterHasText = (f: BoardFilter): boolean => f.query.trim() !== ''

export const boardFilterOn = (board: Board, f: BoardFilter): boolean => boardFilterHasText(f) || boardFilterCount(board, f) > 0

function hasWords(item: BoardItem, words: readonly string[]): boolean {
  const text = fold(`#${item.number} ${item.title}`)
  return words.every((word) => text.includes(word))
}

function passes(board: Board, item: BoardItem, f: BoardFilter): boolean {
  if (f.review && !boardItemWaitsForUser(board, item)) return false
  if (f.status && (item.closed || boardShownStatus(item) !== f.status)) return false
  if (f.typeId && item.typeId !== f.typeId) return false
  return !f.holder || (!!item.holder && boardHolderKey(item.holder) === f.holder)
}

export function filterBoardItems(board: Board, items: readonly BoardItem[], f: BoardFilter): BoardItem[] {
  const topic = boardFilterTopic(board, f)
  const words = fold(f.query).split(/\s+/)
  return items.filter((item) => (!topic || item.topicId === topic.id) && passes(board, item, f) && hasWords(item, words))
}

export function boardHolders(board: Board): BoardActor[] {
  const byKey = new Map<string, BoardActor>()
  for (const item of boardOpenItems(board)) if (item.holder) byKey.set(boardHolderKey(item.holder), item.holder)
  return [...byKey.values()]
}
