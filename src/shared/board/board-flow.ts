// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardCommand, BoardItem, BoardOutputDraft } from '@shared/protocol'
import { boardOutputsRefusal } from './board-limits'
import { boardReasonRefusal, heldByOther } from './board-items'
import {
  boardReviewOn,
  boardStageIndex,
  boardStageIsUsable,
  boardStageName,
  boardStageRecord,
  boardStagesForItem,
  nextBoardStage
} from './board-read'
import { approveBoardItemByMove } from './board-review'
import {
  BOARD_UNBLOCKED,
  addOutputsToStage,
  advanceBoardItem,
  historyLine,
  isBoardRefused,
  itemApplied,
  patchStageRecord,
  refuseBoard,
  thenApply,
  withAnyItem,
  withOpenItem,
  withoutMoveSkips,
  type BoardRuling,
  type BoardStep
} from './board-step'

type Command<K extends BoardCommand['op']> = Extract<BoardCommand, { op: K }>

const UNFINISHED = { finishedBy: undefined, finishedAt: undefined, asked: undefined, approvedBy: undefined } as const

export function finishBoardStage(step: BoardStep, command: Command<'finish'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => finishStage(step, item, command.outputs))
}

export function askBoardApproval(step: BoardStep, command: Command<'ask_approval'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    const asked = !boardReviewOn(step.board, item, item.stageId)
    return heldByOther(step, item) ?? finishStage(step, item, command.outputs, asked)
  })
}

export function moveBoardItem(step: BoardStep, command: Command<'move'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    const refusal = unusedStageRefusal(step, item, command.toStageId)
    if (refusal) return refusal
    const to = boardStageIndex(step.board, command.toStageId)
    const from = boardStageIndex(step.board, item.stageId)
    if (to === from) return refuseBoard('already_there')
    return to < from ? moveBack(step, item, command.toStageId) : moveForward(step, item, command)
  })
}

export function moveBoardItemBack(step: BoardStep, command: Command<'move_back'>): BoardRuling {
  return withAnyItem(step, command.itemNumber, (item) => {
    const { toStageId } = command
    if (item.closed) return refuseBoard('closed', 'Only the user reopens it, so add a new item instead.')
    if (item.status === 'in_review') return refuseBoard('waiting_for_review', 'If you found a fault, add a note for the reviewer.')
    const refusal = heldByOther(step, item) ?? unusedStageRefusal(step, item, toStageId) ?? reasonRefused(command.reason)
    if (refusal) return refusal
    if (toStageId === item.stageId) return refuseBoard('already_there')
    if (boardStageIndex(step.board, toStageId) > boardStageIndex(step.board, item.stageId)) return refuseBoard('not_earlier')
    const comment = command.reason.trim()
    const sentBack = [...boardStageRecord(item, toStageId).sentBack, { by: step.actor, comment, at: step.context.at }]
    const reopened = patchStageRecord(unfinishedFrom(step, withoutMoveSkips(step.board, item, toStageId), toStageId), toStageId, { skipped: undefined, sentBack })
    const moved = { ...reopened, stageId: toStageId, status: 'todo' as const, holder: undefined, ...BOARD_UNBLOCKED }
    return itemApplied(step, moved, [historyLine(step, item, `Moved back to ${boardStageName(step.board, toStageId)}`, comment)])
  })
}

export function skipBoardStage(step: BoardStep, command: Command<'skip'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    const refusal = unusedStageRefusal(step, item, command.stageId) ?? reasonRefused(command.reason)
    if (refusal) return refusal
    const to = boardStageIndex(step.board, command.stageId)
    const from = boardStageIndex(step.board, item.stageId)
    if (to < from) return refuseBoard('stage_passed')
    if (to === from && item.status === 'in_review') return refuseBoard('waiting_for_review')
    const toSee = step.actor.kind === 'session' && whatNeedsReview(step, item, command.stageId)
    if (toSee) return refuseBoard('needs_review', toSee)
    const reason = command.reason.trim()
    const skipped = patchStageRecord(item, command.stageId, { skipped: { reason, by: step.actor } })
    const next = to === from ? advanceBoardItem(step.board, skipped, step.context.at) : skipped
    return itemApplied(step, next, [historyLine(step, item, `Skipped ${boardStageName(step.board, command.stageId)}`, reason)])
  })
}

function whatNeedsReview({ board }: BoardStep, item: BoardItem, stageId: string): string | undefined {
  if (!boardReviewOn(board, item, stageId)) return undefined
  const { outputs, sentBack, movedBack, review } = boardStageRecord(item, stageId)
  if (outputs.length) return 'It has outputs or notes, so finish it instead and its reviewer sees them.'
  if (sentBack.length || movedBack) return 'It was sent back, or the item was moved back to it: do the work, then finish it.'
  if (review) return 'The user asked to review it on this item, so finish it instead.'
  return nextBoardStage(board, { ...item, stageId }) ? undefined : 'It’s the item’s last stage, so finish it instead: a skip would close the item unreviewed.'
}

export function setBoardStageReview(step: BoardStep, command: Command<'set_review'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    const refusal = unusedStageRefusal(step, item, command.stageId)
    if (refusal) return refusal
    const action = `Turned approval ${command.review ? 'on' : 'off'} for ${boardStageName(step.board, command.stageId)}`
    return itemApplied(step, patchStageRecord(item, command.stageId, { review: command.review }), [historyLine(step, item, action)])
  })
}

function finishStage(step: BoardStep, item: BoardItem, outputs: readonly BoardOutputDraft[], asked = false): BoardRuling {
  if (item.status === 'in_review') return refuseBoard('waiting_for_review')
  const record = boardStageRecord(item, item.stageId)
  if (record.outputs.length + outputs.length === 0) return refuseBoard('needs_output')
  const refused = boardOutputsRefusal(record.outputs.length, outputs)
  if (refused) return { refused }
  const { actor, context, board } = step
  const finishedPatch = { ...UNFINISHED, finishedBy: actor, finishedAt: context.at, asked: asked || undefined }
  const finished = patchStageRecord(addOutputsToStage(step, item, item.stageId, outputs), item.stageId, finishedPatch)
  const next = asked || boardReviewOn(board, item, item.stageId)
    ? { ...finished, status: 'in_review' as const, ...BOARD_UNBLOCKED }
    : advanceBoardItem(board, finished, context.at)
  const action = `${asked ? 'Asked for approval of' : 'Finished'} ${boardStageName(board, item.stageId)}`
  return itemApplied(step, next, [historyLine(step, item, action)])
}

export function moveBack(step: BoardStep, item: BoardItem, stageId: string): BoardRuling {
  const cleared = { ...UNFINISHED, skipped: undefined, movedBack: true }
  const again = patchStageRecord(withoutMoveSkips(step.board, item, stageId), stageId, cleared)
  const reopened = { ...again, stageId, status: 'in_progress' as const, closed: undefined, hold: undefined, ...BOARD_UNBLOCKED }
  const action = item.closed ? 'Reopened in' : 'Moved back to'
  return itemApplied(step, reopened, [historyLine(step, item, `${action} ${boardStageName(step.board, stageId)}`)])
}

function unfinishedFrom(step: BoardStep, item: BoardItem, stageId: string): BoardItem {
  const again = step.board.stages.slice(boardStageIndex(step.board, stageId)).filter(({ id }) => item.stages[id])
  return again.reduce((next, { id }) => patchStageRecord(next, id, UNFINISHED), item)
}

function moveForward(step: BoardStep, item: BoardItem, command: Command<'move'>): BoardRuling {
  if (nextBoardStage(step.board, item)?.id !== command.toStageId)
    return refuseBoard(boardStageIsUsable(step.board, item, command.toStageId) ? 'one_stage_at_a_time' : 'stage_not_used')
  if (item.status === 'in_review')
    return step.actor.kind === 'user' ? approveBoardItemByMove(step, item) : refuseBoard('waiting_for_review')
  const finished = finishStage(step, item, command.outputs ?? [])
  if (isBoardRefused(finished) || step.actor.kind !== 'user') return finished
  const inReview = finished.board.items.find((i) => i.id === item.id && i.status === 'in_review')
  return inReview ? thenApply(finished, (board) => approveBoardItemByMove({ ...step, board }, inReview)) : finished
}

export function unusedStageRefusal(step: BoardStep, item: BoardItem, stageId: string): BoardRuling | undefined {
  if (boardStageIndex(step.board, stageId) < 0) return refuseBoard('no_such_stage')
  return boardStagesForItem(step.board, item).some((s) => s.id === stageId) ? undefined : refuseBoard('stage_not_used')
}

function reasonRefused(reason: string): BoardRuling | undefined {
  const refusal = boardReasonRefusal(reason, 'The reason')
  return refusal ? { refused: refusal } : undefined
}
