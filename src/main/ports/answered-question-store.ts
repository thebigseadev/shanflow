// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentQuestion, SendOutcome, SessionId, SettledCard } from '@shared/protocol'

export interface QuestionAnchor {
  turnId: string
  afterItemId?: string | undefined
}

export interface UserInputAsk {
  signal?: AbortSignal | undefined
  anchor?: QuestionAnchor | undefined
}

export interface AnsweredQuestionEntry {
  toolUseId: string
  questions: AgentQuestion[]
  answers: string[][] | null
  at: number
  late?: true | undefined
  turnId?: string | undefined
  afterItemId?: string | undefined
}

export interface SettledCardEntry extends QuestionAnchor {
  card: SettledCard
  at: number
}

export type SettledEntry = AnsweredQuestionEntry | SettledCardEntry

export interface LateSendEntry {
  sendId: string
  targetId?: SessionId
  targetTitle?: string
  outcome: SendOutcome
  at: number
}

export interface AnsweredQuestionStore {
  record(agentSessionId: string, entry: SettledEntry | LateSendEntry): void
  delete(agentSessionId: string): void
  copy(fromAgentSessionId: string, toAgentSessionId: string): void
}
