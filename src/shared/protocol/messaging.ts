// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardActor } from './board'
import type { BoardImageFile } from './board-images'
import type { ProjectId, SessionId } from './brand'
import type { BaseEvent } from './domain'
import type { FamilyRelation, UserNest } from './nesting'
import type { PromptAttachments, PromptImage, SendCommand } from './session-options'

export interface BoardReviewNote {
  itemNumber: number
  stageName: string
  verdict: 'approved' | 'sent_back' | 'replied'
  by: BoardActor
  nextStage?: string | undefined
  comment?: string | undefined
  images?: Pick<BoardImageFile, 'name' | 'path'>[] | undefined
}

export interface MessageProvenance {
  id?: SessionId
  title: string
  project: string
}

export interface MsgCandidate {
  id: string
  title: string
  project?: string
  lastActive?: number
  presence?: 'running' | 'waiting' | 'idle'
}

export interface QueueItemView {
  id: string
  kind: 'own' | 'inbound'
  text: string
  from?: MessageProvenance
  title?: string
  mention?: SendMention
  hasImages?: boolean
  imageCount?: number
  hasFiles?: boolean
  hasNotes?: boolean
}

export interface SendMention {
  id?: string
  name: string
}

export interface SendCheckIn {
  reason: 'loop' | 'burst'
  count: number
}

export type SendDelivery = 'steer' | 'queue'

export type SendOutcome = 'steered' | 'queued' | 'started' | 'held' | 'cantSteer'

export type InboundDelivery = 'steered' | 'queued'

export interface ChatMessage {
  fromTitle: string
  at: string
  text: string
  title?: string
  mine: boolean
}

export interface ConversationSummary {
  peerId: string
  lastText: string
  lastTitle?: string
  lastAt: string
  lastFromTitle: string
  lastMine: boolean
}

export interface AgentQuestion {
  header: string
  question: string
  options: { label: string; description?: string }[]
  multiSelect: boolean
  allowOther?: boolean
  secret?: boolean
}

export interface QuestionAnswer {
  questions: AgentQuestion[]
  answers: string[][]
}

export interface MessagingApi {
  answerDisambiguation(requestId: string, targetSessionId: string | null): Promise<void>
  answerSendConfirm(requestId: string, send: boolean, trust?: boolean, editedBody?: string): Promise<void>
  retractSend(sendId: string): Promise<boolean>
  setSendTrust(sessionId: string, all: boolean, targets: string[]): Promise<void>
  deliverInbound(sessionId: string, sendId: string): Promise<void>
  declineInbound(sessionId: string, sendId: string): Promise<void>
  setQueuePaused(sessionId: string, paused: boolean): Promise<void>
  removeQueued(sessionId: string, clientMsgId: string): Promise<void>
  sendQueuedNow(sessionId: string, clientMsgId: string): Promise<void>
  reorderQueue(sessionId: string, orderedIds: string[]): Promise<void>
  markRead(sessionId: string, peerId?: string): Promise<void>
  getChatHistory(sessionId: string, peerId: string): Promise<ChatMessage[]>
  listConversations(sessionId: string): Promise<ConversationSummary[]>
}

export type MessagingEvent =
  | (BaseEvent & {
      type: 'message.injected'
      from: MessageProvenance
      body: string
      title?: string
      needsResponse?: boolean
      steer?: boolean
      clientMsgId?: string
      delivery?: InboundDelivery
      nest?: UserNest
      board?: BoardReviewNote
      images?: PromptImage[]
    })
  | (BaseEvent & {
      type: 'message.sent'
      targetId: SessionId
      targetTitle: string
      outcome: SendOutcome
      sendId: string
      title?: string
      trusted?: boolean
      relation?: FamilyRelation
      late?: true
    })
  | (BaseEvent & { type: 'message.blocked'; targetTitle: string; body: string })
  | (BaseEvent & { type: 'message.declined'; sendId: string })
  | (BaseEvent & {
      type: 'queue.state'
      items: QueueItemView[]
      paused: boolean
      held: boolean
    })
  | (BaseEvent & {
      type: 'queue.injected'
      clientMsgId: string
      text: string
      steer?: boolean
      command?: SendCommand
      answer?: QuestionAnswer
      imageCount?: number
      attachments?: PromptAttachments
    })
  | (BaseEvent & {
      type: 'message.disambiguate'
      requestId: string
      query: string
      candidates: MsgCandidate[]
      unmatched?: true
    })
  | (BaseEvent & {
      type: 'message.confirm'
      requestId: string
      targetId: string
      targetTitle: string
      projectId: ProjectId
      projectName: string
      body: string
      title?: string
      needsResponse?: boolean
      checkIn?: SendCheckIn
      mentioned?: string
      delivery: SendDelivery
    })
  | (BaseEvent & { type: 'sendTrust.changed'; all: boolean; targets: string[] })
  | (BaseEvent & {
      type: 'question.asked'
      requestId: string
      toolUseId: string
      questions: AgentQuestion[]
      async?: true
    })
  | { type: 'inbox'; counts: Record<string, number>; peers: Record<string, Record<string, number>> }
