// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ScheduleCoreRef } from '../schedule/schedule-core'
import type { BoardCoreRef } from '../board/board-core'
import type { ScheduleGate } from '../schedule/schedule-gate'
import type { AgentEvent, AgentQuestion, ElicitationAnswer, ScheduleNote } from '@shared/protocol'
import type { McpElicitationRequest, PermissionOutcome, SettledEntry, ToolPermissionRequest, UserInputAsk } from '../../ports'
import type { StatusFacts } from '../status/status-authority'
import type { AsyncQuestions } from '../gates/async-questions'
import type { CardGrants } from '../gates/card-grants'
import type { ExtensionAskGate } from '../gates/extension-ask'
import type { CrossSessionSends } from '../messaging/cross-session-tools'
import type { OwnQueued } from '../messaging/queue-view'
import type { TurnEvents } from './turn-events'

export interface TurnGates {
  hasOpenGate(sessionId: string): boolean
  cancelGates(sessionId: string): void
  requestPermission(sessionId: string, projectPath: string, req: ToolPermissionRequest): Promise<PermissionOutcome>
  askQuestion(sessionId: string, input: Record<string, unknown>, toolUseId: string, signal?: AbortSignal): Promise<string | null>
  askUserInput(
    sessionId: string,
    questions: AgentQuestion[],
    toolUseId: string,
    ask?: UserInputAsk
  ): Promise<string[][] | null>
  recordSettled(sessionId: string, entry: SettledEntry): void
  elicit(sessionId: string, req: McpElicitationRequest, signal: AbortSignal): Promise<ElicitationAnswer>
  readonly asyncQuestions: Pick<AsyncQuestions, 'asked' | 'replied'>
  holdGates(sessionId: string): boolean
  hasHeldGate(sessionId: string): boolean
  dropHeldGates(sessionId: string): void
  readonly schedules: Pick<ScheduleGate, 'open'>
  note(sessionId: string, note: ScheduleNote): void
  readonly cardGrants?: Pick<CardGrants, 'revokeServer'>
  readonly extensionAsks?: Pick<ExtensionAskGate, 'ask' | 'connected' | 'dismiss' | 'forget'>
}

export interface AgentMessaging extends CrossSessionSends {
  setQueuePaused(sessionId: string, paused: boolean): void
  isQueuePaused(sessionId: string): boolean
  enqueuePrompt(sessionId: string, item: Omit<OwnQueued, 'seq'>): void
  queuedSessionIds(): string[]
  heldReport(sessionId: string): string | undefined
  heldReportCarried(sessionId: string): void
}

export interface TurnSeams {
  emit(event: AgentEvent): void
  schedules?: ScheduleCoreRef
  board?: BoardCoreRef
  gates: TurnGates
  messaging: AgentMessaging
  events: TurnEvents
  status: StatusFacts
  stopTurn?(sessionId: string): Promise<void>
}
