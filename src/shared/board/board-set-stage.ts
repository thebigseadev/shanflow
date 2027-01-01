// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardCommand, BoardHistoryLine, BoardItem, BoardMoveSkip } from '@shared/protocol'
import { moveBack, unusedStageRefusal } from './board-flow'
import { boardStageIndex, boardStageName, boardStageRecord, boardStagesForItem } from './board-read'
import { reviewFacts } from './board-review'
import { BOARD_UNBLOCKED, historyLine, itemApplied, patchStageRecord, refuseBoard, withAnyItem, type BoardRuling, type BoardStep } from './board-step'

type Command<K extends BoardCommand['op']> = Extract<BoardCommand, { op: K }>

const MOVES = /^(Moved (back )?to (?!another topic$)|Reopened|Marked Done|Cancelled|Finished |Approved )/

export const boardLineMoves = ({ action }: BoardHistoryLine): boolean => MOVES.test(action)

export function setBoardItemStage(step: BoardStep, command: Command<'set_stage'>): BoardRuling {
  const { board } = step
  const { itemNumber, toStageId } = command
  return withAnyItem(step, itemNumber, (item) => {
    const refusal = unusedStageRefusal(step, item, toStageId)
    if (refusal) return refusal
    if (!item.closed && toStageId === item.stageId) return refuseBoard('already_there')
    const to = boardStageIndex(board, toStageId)
    if (to <= boardStageIndex(board, item.stageId)) return moveBack(step, item, toStageId)
    const passed = settleStages(step, item, to, { to: 'stage', stage: boardStageName(board, toStageId) })
    return item.closed ? moveBack(step, passed, toStageId) : moveOn(step, item, passed, toStageId)
  })
}

export function markBoardItemDone(step: BoardStep, command: Command<'mark_done'>): BoardRuling {
  return withAnyItem(step, command.itemNumber, (item) => {
    if (item.closed?.kind === 'done') return refuseBoard('closed')
    const settled = settleStages(step, item, step.board.stages.length, { to: 'done' })
    const closed = { kind: 'done', at: step.context.at } as const
    return itemApplied(step, { ...settled, ...BOARD_UNBLOCKED, closed, holder: undefined, hold: undefined }, [historyLine(step, item, 'Marked Done')])
  })
}

function moveOn(step: BoardStep, item: BoardItem, passed: BoardItem, toStageId: string): BoardRuling {
  const nextStageName = boardStageName(step.board, toStageId)
  const waited = item.status === 'in_review'
  const left = waited ? patchStageRecord(passed, item.stageId, { approvedBy: step.actor }) : passed
  const moved = { ...patchStageRecord(left, toStageId, { skipped: undefined }), stageId: toStageId, status: 'todo' as const, holder: undefined, ...BOARD_UNBLOCKED }
  const line = historyLine(step, item, `Moved to ${nextStageName}`)
  if (!waited) return itemApplied(step, moved, [line])
  const facts = reviewFacts(step, item)
  const applied = itemApplied(step, moved, [historyLine(step, item, `Approved ${facts.stageName}`), line])
  return { ...applied, reviewEnded: { ...facts, verdict: 'approved', nextStageName } }
}

const skipWords = (by: BoardMoveSkip): string => (by.to === 'done' ? 'marked it Done' : `moved it to ${by.stage}`)

function settleStages({ board, actor, context }: BoardStep, item: BoardItem, end: number, byMove: BoardMoveSkip): BoardItem {
  const from = boardStageIndex(board, item.stageId)
  const left = boardStagesForItem(board, item).filter(({ id }) => boardStageIndex(board, id) >= from && boardStageIndex(board, id) < end)
  return left.reduce((next, { id }) => {
    const { skipped, outputs, finishedBy, finishedAt } = boardStageRecord(item, id)
    if (skipped && !skipped.byMove) return next
    if (!finishedBy && outputs.length === 0) return patchStageRecord(next, id, { skipped: { reason: skipWords(byMove), by: actor, byMove } })
    return patchStageRecord(next, id, { finishedBy: finishedBy ?? actor, finishedAt: finishedAt ?? context.at })
  }, item)
}
