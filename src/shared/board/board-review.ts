// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardActor, BoardCommand, BoardHistoryLine, BoardItem } from '@shared/protocol'
import { BOARD_USER } from './board-defaults'
import { BOARD_LIMITS, boardTextOverLimit } from './board-limits'
import { boardItemReviewer, boardStageName, boardStageRecord, sameBoardActor } from './board-read'
import {
  BOARD_UNBLOCKED,
  advanceBoardItem,
  historyLine,
  itemApplied,
  patchStageRecord,
  refuseBoard,
  withOpenItem,
  type BoardReviewEnded,
  type BoardRuling,
  type BoardStep
} from './board-step'

type Command<K extends BoardCommand['op']> = Extract<BoardCommand, { op: K }>

export function approveBoardItem(step: BoardStep, command: Command<'approve'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    const comment = command.comment?.trim() || undefined
    const over = boardTextOverLimit('The comment', comment, BOARD_LIMITS.textChars)
    if (over) return { refused: over }
    return reviewRefusal(step, item) ?? approveInReview(step, item, `Approved ${boardStageName(step.board, item.stageId)}`, comment)
  })
}

export function approveBoardItemByMove(step: BoardStep, item: BoardItem): BoardRuling {
  return approveInReview(step, item, `Approved ${boardStageName(step.board, item.stageId)} (moved)`)
}

export function sendBackBoardItem(step: BoardStep, command: Command<'send_back'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    const refusal = reviewRefusal(step, item)
    if (refusal) return refusal
    const comment = command.comment.trim()
    const images = answerImages(step)
    if (!comment && !images.images) return refuseBoard('needs_comment')
    const over = boardTextOverLimit('The comment', comment, BOARD_LIMITS.textChars)
    if (over) return { refused: over }
    const record = boardStageRecord(item, item.stageId)
    const sentBack = [...record.sentBack, { by: step.actor, comment, at: step.context.at, ...images }]
    const facts = reviewFacts(step, item)
    const reopened = resumedBy(patchStageRecord(item, item.stageId, { sentBack }), facts.tell)
    const line = withImageCount(historyLine(step, item, `Sent back ${boardStageName(step.board, item.stageId)}`, comment), images)
    const applied = itemApplied(step, reopened, [line])
    return { ...applied, reviewEnded: { ...facts, verdict: 'sent_back', comment, ...images } }
  })
}

export function replyOnBoardItem(step: BoardStep, command: Command<'reply'>): BoardRuling {
  return withOpenItem(step, command.itemNumber, (item) => {
    if (item.status !== 'blocked') return refuseBoard('not_blocked')
    if (item.blockedBy?.kind !== 'session') return refuseBoard('nobody_to_reply')
    if (!sameBoardActor(item.blockedBy, command.to) || item.blockedReason !== command.reason) return refuseBoard('block_changed')
    const text = command.text.trim()
    const images = answerImages(step)
    if (!text && !images.images) return refuseBoard('needs_reply')
    const over = boardTextOverLimit('The reply', text, BOARD_LIMITS.textChars)
    if (over) return { refused: over }
    const earlier = boardStageRecord(item, item.stageId).replies ?? []
    const replies = [...earlier, { by: step.actor, text, at: step.context.at, ...images }]
    const resumed = { ...resumedBy(patchStageRecord(item, item.stageId, { replies }), item.blockedBy), ...BOARD_UNBLOCKED }
    const applied = itemApplied(step, resumed, [withImageCount(historyLine(step, item, 'Replied', text), images)])
    return { ...applied, reviewEnded: { ...reviewFacts(step, item), tell: item.blockedBy, verdict: 'replied', comment: text, ...images } }
  })
}

const resumedBy = (item: BoardItem, told: BoardActor): BoardItem => ({
  ...item,
  status: 'in_progress',
  holder: item.holder ?? (told.kind === 'session' ? told : undefined)
})

type AnswerImages = Pick<BoardReviewEnded, 'images'>

const answerImages = ({ context: { images } }: BoardStep): AnswerImages => (images?.length ? { images } : {})

const withImageCount = (line: BoardHistoryLine, { images }: AnswerImages): BoardHistoryLine =>
  images ? { ...line, images: images.length } : line

function reviewRefusal(step: BoardStep, item: BoardItem): BoardRuling | undefined {
  if (item.status !== 'in_review') return refuseBoard('not_in_review')
  const { actor } = step
  if (actor.kind === 'user') return undefined
  const finishedBy = boardStageRecord(item, item.stageId).finishedBy
  if (finishedBy && sameBoardActor(finishedBy, actor)) return refuseBoard('own_review')
  return sameBoardActor(boardItemReviewer(step.board, item), actor) ? undefined : refuseBoard('not_reviewer')
}

function approveInReview(step: BoardStep, item: BoardItem, action: string, comment?: string): BoardRuling {
  const approved = patchStageRecord(item, item.stageId, { approvedBy: step.actor })
  const advanced = advanceBoardItem(step.board, approved, step.context.at)
  const nextStageName = advanced.closed ? undefined : boardStageName(step.board, advanced.stageId)
  const applied = itemApplied(step, advanced, [historyLine(step, item, action, comment)])
  return { ...applied, reviewEnded: { ...reviewFacts(step, item), verdict: 'approved', comment, nextStageName } }
}

export function reviewFacts(step: BoardStep, item: BoardItem): Omit<BoardReviewEnded, 'verdict'> {
  return {
    itemNumber: item.number,
    itemTitle: item.title,
    stageId: item.stageId,
    stageName: boardStageName(step.board, item.stageId),
    by: step.actor,
    tell: boardStageRecord(item, item.stageId).finishedBy ?? BOARD_USER
  }
}
