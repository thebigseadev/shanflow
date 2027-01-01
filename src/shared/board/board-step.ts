// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  Board,
  BoardActor,
  BoardChange,
  BoardHistoryLine,
  BoardImage,
  BoardItem,
  BoardOutput,
  BoardOutputDraft,
  BoardRefusal,
  BoardRefusalReason,
  BoardStageRecord
} from '@shared/protocol'
import { newBoardOutputs, splitRepeatedOutputs } from './board-outputs'
import { boardRefusal } from './board-refusals'
import { boardItemByNumber, boardStageIndex, boardStageRecord, nextBoardStage } from './board-read'

export interface BoardApplyContext {
  readonly at: number
  readonly newId: string
  readonly images?: BoardImage[] | undefined
}

export interface BoardReviewEnded {
  itemNumber: number
  itemTitle: string
  stageId: string
  stageName: string
  verdict: 'approved' | 'sent_back' | 'replied'
  by: BoardActor
  tell: BoardActor
  comment?: string | undefined
  images?: BoardImage[] | undefined
  nextStageName?: string | undefined
}

export interface BoardApplied {
  board: Board
  lines: BoardHistoryLine[]
  change: BoardChange
  itemNumber?: number | undefined
  reviewEnded?: BoardReviewEnded | undefined
}

export type BoardRuling = BoardApplied | { refused: BoardRefusal }

export interface BoardStep {
  readonly board: Board
  readonly actor: BoardActor
  readonly context: BoardApplyContext
}

export const BOARD_UNBLOCKED = { blockedReason: undefined, blockedBy: undefined } as const

export const refuseBoard = (reason: BoardRefusalReason, detail?: string): BoardRuling => ({
  refused: boardRefusal(reason, detail)
})

export const isBoardRefused = (ruling: BoardRuling): ruling is { refused: BoardRefusal } => 'refused' in ruling

export function historyLine(step: BoardStep, item: BoardItem, action: string, detail?: string): BoardHistoryLine {
  const line: BoardHistoryLine = { at: step.context.at, itemId: item.id, actor: step.actor, action }
  return detail ? { ...line, detail } : line
}

export function withOpenItem(step: BoardStep, itemNumber: number, act: (item: BoardItem) => BoardRuling): BoardRuling {
  const item = boardItemByNumber(step.board, itemNumber)
  if (!item) return refuseBoard('no_such_item', `#${itemNumber}`)
  return item.closed ? refuseBoard('closed') : act(item)
}

export function withAnyItem(step: BoardStep, itemNumber: number, act: (item: BoardItem) => BoardRuling): BoardRuling {
  const item = boardItemByNumber(step.board, itemNumber)
  return item ? act(item) : refuseBoard('no_such_item', `#${itemNumber}`)
}

export const itemApplied = (step: BoardStep, item: BoardItem, lines: BoardHistoryLine[]): BoardApplied =>
  itemAppliedUnlinked(step, linkBoardActor(item, step.actor), lines)

export function itemAppliedUnlinked(step: BoardStep, item: BoardItem, lines: BoardHistoryLine[]): BoardApplied {
  const { at } = step.context
  const index = step.board.items.findIndex((i) => i.id === item.id)
  const before = step.board.items[index]
  const same = before?.stageId === item.stageId && before.status === item.status && before.closed === item.closed
  const touched = { ...item, updatedAt: at, statusAt: same ? item.statusAt : at }
  const items = step.board.items.map((i) => (i.id === item.id ? touched : i))
  return {
    board: { ...step.board, items },
    lines,
    change: { kind: 'item', item: touched, index },
    itemNumber: item.number
  }
}

export function thenApply(first: BoardApplied, next: (board: Board) => BoardRuling): BoardRuling {
  const second = next(first.board)
  return isBoardRefused(second) ? second : { ...second, lines: [...first.lines, ...second.lines] }
}

export function patchStageRecord(item: BoardItem, stageId: string, patch: Partial<BoardStageRecord>): BoardItem {
  return { ...item, stages: { ...item.stages, [stageId]: { ...boardStageRecord(item, stageId), ...patch } } }
}

export function withoutMoveSkips(board: Board, item: BoardItem, fromStageId: string): BoardItem {
  const ahead = board.stages.slice(boardStageIndex(board, fromStageId))
  return ahead.filter(({ id }) => item.stages[id]?.skipped?.byMove).reduce((next, { id }) => patchStageRecord(next, id, { skipped: undefined }), item)
}

export function addOutputsToStage(step: BoardStep, item: BoardItem, stageId: string, drafts: readonly BoardOutputDraft[]): BoardItem {
  const { listed, fresh } = splitRepeatedOutputs(boardStageRecord(item, stageId).outputs, step.actor, drafts)
  const added = newBoardOutputs(item, step.actor, fresh)
  const noted = patchStageRecord(item, stageId, { outputs: [...listed, ...added] })
  return added.reduce(linkOutput, noted)
}

export function advanceBoardItem(board: Board, item: BoardItem, at: number): BoardItem {
  const next = nextBoardStage(board, item)
  const moved = { ...item, ...BOARD_UNBLOCKED, holder: undefined }
  return next ? { ...moved, stageId: next.id, status: 'todo' } : { ...moved, closed: { kind: 'done', at } }
}

function linkBoardActor(item: BoardItem, actor: BoardActor): BoardItem {
  return actor.kind === 'session' ? addLink(item, 'session', actor.sessionId) : item
}

function linkOutput(item: BoardItem, output: BoardOutput): BoardItem {
  if (output.kind === 'commit') return addLink(item, 'commit', output.sha)
  return output.kind === 'branch' ? addLink(item, 'branch', output.name) : item
}

function addLink(item: BoardItem, kind: BoardItem['links'][number]['kind'], ref: string): BoardItem {
  return item.links.some((l) => l.kind === kind && l.ref === ref) ? item : { ...item, links: [...item.links, { kind, ref }] }
}
