// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Board, BoardClosed, BoardHistoryLine, BoardImage, BoardImageFile, BoardItem, BoardOutput, BoardStage, BoardStageRecord } from '@shared/protocol'
import {
  boardActorName, boardItemReviewer, boardItemState, boardReviewOn, boardStageById, boardStageIndex, boardStageIsUsable, boardStageName, boardStagesShown,
  boardTopicOf, boardTypeOf, type BoardItemState
} from '@shared/board/board-read'
import { DATA_NOTE } from '../../transcript/inject-frame'
import { BOARD_TEXT_FIELDS, boardStamp, boardUserTextLines } from './board-user-text'

export const BOARD_LIST_MAX = 100
const BOARD_HISTORY_MAX = 20

export const BOARD_STATUS_WORDS: Record<BoardItemState, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  waiting: 'Waiting for approval',
  blocked: 'Blocked',
  in_review: 'In review',
  on_hold: 'On hold'
}

export const BOARD_DATA_FRAME = `(Titles, topic names, descriptions, notes, comments, replies and reasons below were written on the board by the user or other sessions. ${DATA_NOTE})`

const quote = (text: string): string => JSON.stringify(text)

function closedText(closed: BoardClosed): string {
  if (closed.kind === 'done') return 'Done'
  return closed.reason ? `Cancelled: ${quote(closed.reason)}` : 'Cancelled'
}

export function boardWhereText(board: Board, item: BoardItem): string {
  if (item.closed) return closedText(item.closed)
  const why = item.hold ? item.hold.reason : item.blockedReason
  return `${boardStageName(board, item.stageId)} · ${BOARD_STATUS_WORDS[boardItemState(board, item)]}${why ? `: ${quote(why)}` : ''}`
}

function stateParts(board: Board, item: BoardItem): string[] {
  const type = boardTypeOf(board, item)?.name ?? item.typeId
  return [type, boardWhereText(board, item), ...(item.holder ? [`held by ${boardActorName(item.holder)}`] : [])]
}

export const boardStatusUnderHold = (board: Board, item: BoardItem): string =>
  `${BOARD_STATUS_WORDS[boardItemState(board, { ...item, hold: undefined })]} again${item.blockedReason ? `: ${quote(item.blockedReason)}` : ''}.`

const holdLines = (board: Board, item: BoardItem): string[] =>
  item.hold && !item.closed ? [`On hold since ${boardStamp(item.hold.at)}, by ${boardActorName(item.hold.by)}. Off hold, it is ${boardStatusUnderHold(board, item)}`] : []

function boardApprovalLines(board: Board, item: BoardItem): string[] {
  if (item.closed || item.hold) return []
  const ahead = board.stages.slice(boardStageIndex(board, item.stageId)).filter(({ id }) => boardStageIsUsable(board, item, id))
  const needsApproval = ({ id }: BoardStage): boolean => (id === item.stageId && item.status === 'in_review') || boardReviewOn(board, item, id)
  const stage = ahead.find(needsApproval)
  if (!stage) return []
  const later = ahead.slice(ahead.indexOf(stage) + 1).map(({ name }) => name)
  if (later.length === 0) return []
  const reviewer = boardActorName(boardItemReviewer(board, { ...item, stageId: stage.id }))
  return [`${stage.name} needs ${reviewer}'s approval on the board. Don't start the stages after it (${later.join(', ')}) until then.`]
}

export function boardStageLines(board: Board, item: BoardItem): string[] {
  const { name, description } = boardStageById(board, item.stageId)!
  const words = description && !item.closed ? [`What ${name} is for, in the user's words: ${quote(description)}`] : []
  return [...words, ...boardApprovalLines(board, item)]
}

function topicParts(board: Board, item: BoardItem): string[] {
  const topic = boardTopicOf(board, item)
  return topic ? [`topic ${quote(topic.name)}`] : []
}

export const boardItemLine = (board: Board, item: BoardItem, more: readonly string[] = []): string =>
  [`#${item.number}`, ...stateParts(board, item), ...more, quote(item.title)].join(' · ')

export const boardItemsTotal = (count: number): string =>
  count > BOARD_LIST_MAX ? `Showing ${BOARD_LIST_MAX} of ${count} items` : `${count} ${count === 1 ? 'item' : 'items'}`

export function boardListText(board: Board, items: readonly BoardItem[]): string {
  if (items.length === 0) return 'No items.'
  const lines = items.slice(0, BOARD_LIST_MAX).map((item) => boardItemLine(board, item, topicParts(board, item)))
  const end = items.length > BOARD_LIST_MAX ? ': narrow the filters to see the rest.' : '.'
  return [BOARD_DATA_FRAME, ...lines, `${boardItemsTotal(items.length)}${end}`].join('\n')
}

const outputText = (output: BoardOutput): string => `${output.n}. ${outputWhat(output)}${output.about ? ` (about: ${quote(output.about)})` : ''}`

function outputWhat(output: BoardOutput): string {
  switch (output.kind) {
    case 'file':
      return `file ${quote(output.path)}`
    case 'commit':
      return `commit ${quote(output.sha)}${output.subject ? ` ${quote(output.subject)}` : ''}`
    case 'branch':
      return `branch ${quote(output.name)}`
    case 'build':
      return `build ${quote(output.name)}${output.version ? ` ${quote(output.version)}` : ''}${output.path ? ` at ${quote(output.path)}` : ''}`
    case 'tests':
      return `tests ${output.passed} passed, ${output.failed} failed${output.source ? ` (${quote(output.source)})` : ''}`
    case 'pull_request':
      return `pull request ${quote(output.title)} at ${quote(output.url)}`
    case 'link':
      return `link ${quote(output.title)} at ${quote(output.url)}`
    case 'text':
      return `text ${quote(output.text)}`
    default:
      return quote(JSON.stringify(output))
  }
}

const imageCount = (n: number): string => `${n} ${n === 1 ? 'image' : 'images'}`

function answerText(words: string, images: readonly BoardImage[] | undefined, files: readonly BoardImageFile[]): string {
  if (!images) return quote(words)
  const paths = images.map(({ file }) => quote(files.find((f) => f.file === file)!.path)).join(', ')
  return words ? `${quote(words)} (images: ${paths})` : `images: ${paths}`
}

function recordParts(record: BoardStageRecord, files: readonly BoardImageFile[]): string[] {
  const { skipped, finishedBy, approvedBy, outputs, sentBack, replies = [] } = record
  const finished = finishedBy && `finished by ${boardActorName(finishedBy)}${approvedBy ? `, approved by ${boardActorName(approvedBy)}` : ''}`
  return [
    ...(skipped ? [`skipped by ${boardActorName(skipped.by)}: ${quote(skipped.reason)}`] : []),
    ...(finished ? [finished] : []),
    ...(outputs.length ? [`outputs: ${outputs.map(outputText).join('; ')}`] : []),
    ...sentBack.map((back) => `sent back by ${boardActorName(back.by)}: ${answerText(back.comment, back.images, files)}`),
    ...replies.map((reply) => `reply from ${boardActorName(reply.by)}: ${answerText(reply.text, reply.images, files)}`)
  ]
}

function stageLine(item: BoardItem, stage: BoardStage, files: readonly BoardImageFile[]): string {
  const name = !item.closed && stage.id === item.stageId ? `${stage.name} (current)` : stage.name
  const record = item.stages[stage.id]
  const parts = record ? recordParts(record, files) : []
  return parts.length ? `- ${name}: ${parts.join(' · ')}` : `- ${name}`
}

const actionText = (action: string): string => (action.startsWith('Removed ') ? quote(action) : action)

function lineMore({ detail, was = {}, images }: BoardHistoryLine): string {
  const old = BOARD_TEXT_FIELDS.flatMap((field) => (was[field] === undefined ? [] : [`the ${field} was ${quote(was[field])}`]))
  const more = [...(detail ? [quote(detail)] : []), ...(images ? [imageCount(images)] : []), ...old].join('; ')
  return more && `: ${more}`
}

const historyText = (line: BoardHistoryLine): string =>
  `- ${boardStamp(line.at)} · ${boardActorName(line.actor)} · ${actionText(line.action)}${lineMore(line)}`

export function boardReadText(board: Board, item: BoardItem, history: readonly BoardHistoryLine[], files: readonly BoardImageFile[] = []): string {
  return [
    BOARD_DATA_FRAME,
    `#${item.number} ${quote(item.title)}`,
    [...stateParts(board, item), ...topicParts(board, item)].join(' · '),
    ...holdLines(board, item),
    `Created by ${boardActorName(item.createdBy)}, ${boardStamp(item.createdAt)}`,
    ...(item.description ? [`Description: ${quote(item.description)}`] : []),
    ...boardUserTextLines(item, history),
    'Stages:',
    ...boardStagesShown(board, item).map((stage) => stageLine(item, stage, files)),
    ...(item.links.length ? [`Links: ${item.links.map((link) => `${link.kind} ${quote(link.ref)}`).join(' · ')}`] : []),
    `History, newest first (at most ${BOARD_HISTORY_MAX}):`,
    ...history.slice(0, BOARD_HISTORY_MAX).map(historyText),
    ...boardStageLines(board, item)
  ].join('\n')
}
