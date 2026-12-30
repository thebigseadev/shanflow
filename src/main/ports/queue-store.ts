// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  BoardReviewNote,
  ChildReportRow,
  MessageProvenance,
  PageNotesPart,
  PromptFile,
  PromptImage,
  QuestionAnswer,
  SendMention
} from '@shared/protocol'

export interface QueuedMessage {
  from: MessageProvenance
  fromId: string
  sendId: string
  text: string
  title?: string
  needsResponse?: boolean
  hopsSinceUser: number
  seq: number
  held?: true
  report?: ChildReportRow[]
  board?: BoardReviewNote
}

export interface OwnQueued {
  clientMsgId: string
  text: string
  images?: PromptImage[] | undefined
  files?: PromptFile[] | undefined
  pageNotes?: PageNotesPart | undefined
  mention?: SendMention | undefined
  answer?: QuestionAnswer | undefined
  fromPhone?: true | undefined
  seq: number
  restored?: true
}

export type QueuedRow = { kind: 'own'; item: OwnQueued } | { kind: 'inbound'; item: QueuedMessage }

export interface SavedQueue {
  sessionId: string
  rows: QueuedRow[]
}

export interface QueueStore {
  load(): SavedQueue[]
  save(sessionId: string, rows: readonly QueuedRow[]): void
}
