// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardReviewNote } from '@shared/protocol'
import type { BoardReviewEnded } from '@shared/board/board-rules'
import type { Ports } from '../../ports'
import type { MessageHub } from '../messaging/messaging-delivery'

export interface BoardReviewAnswerDeps {
  readonly messages: Pick<MessageHub, 'deliverBoardReview'>
  readonly ports: Pick<Ports, 'sessionStore'>
}

const IN_PROGRESS = "It's In progress again."

const quote = (text: string): string => JSON.stringify(text)

function reviewWords(ended: BoardReviewEnded): string {
  const item = `#${ended.itemNumber} ${quote(ended.itemTitle)}`
  if (ended.verdict === 'replied')
    return `The user replied on ${item}, which you marked Blocked. Their reply: "${ended.comment}". ${IN_PROGRESS}`
  const who = ended.by.kind === 'user' ? 'The user' : ended.by.name
  const verb = ended.verdict === 'approved' ? 'approved' : 'sent back'
  const next = ended.nextStageName ? `It moved to ${ended.nextStageName}, To do.` : "It's done."
  return `${who} ${verb} ${ended.stageName} on ${item}.${commentWords(ended)} ${ended.verdict === 'sent_back' ? IN_PROGRESS : next}`
}

function commentWords({ by, comment }: BoardReviewEnded): string {
  if (!comment) return ''
  return by.kind === 'user' ? ` Their comment: "${comment}".` : ` ${by.name}'s comment: ${quote(comment)}.`
}

function reviewNote(ended: BoardReviewEnded): BoardReviewNote {
  return {
    itemNumber: ended.itemNumber,
    stageName: ended.stageName,
    verdict: ended.verdict,
    by: ended.by,
    ...(ended.nextStageName ? { nextStage: ended.nextStageName } : {}),
    ...(ended.comment ? { comment: ended.comment } : {})
  }
}

export function answerBoardReview(deps: BoardReviewAnswerDeps, ended: BoardReviewEnded): string | undefined {
  const told = ended.tell.kind === 'session' ? deps.ports.sessionStore.getSession(ended.tell.sessionId) : undefined
  if (!told || told.archived) return undefined
  deps.messages.deliverBoardReview(told.id, { words: reviewWords(ended), note: reviewNote(ended) })
  return told.title
}
