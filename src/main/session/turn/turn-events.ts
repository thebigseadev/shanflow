// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEvent,
  EnteredWorktree,
  PageNotesPart,
  PermissionRequest,
  PromptFile,
  PromptImage,
  SendMention,
  SessionStatus
} from '@shared/protocol'
import type { SteerStopVerdict, TurnChangePoint } from '../../ports'
import type { TurnFacts } from './turn-ends'

export interface TurnFinish {
  parked: boolean
  compact: boolean
  queuedNext: boolean
}

export interface RecoveredSteer {
  clientMsgId: string
  text: string
  images?: PromptImage[] | undefined
  files?: PromptFile[] | undefined
  pageNotes?: PageNotesPart | undefined
  mention?: SendMention | undefined
  fromPhone?: true | undefined
}

export const recoveredSteer = ({ clientMsgId, text, images }: SteerStopVerdict): RecoveredSteer => ({ clientMsgId, text, images })

export interface TurnEventMap {
  agentEvent: [event: AgentEvent]
  changePoint: [sessionId: string, point: TurnChangePoint]
  reviewSignal: [sessionId: string, phase: 'start' | 'recompute']
  warmthChanged: []
  exitPlanResolved: [sessionId: string, toolUseId: string, plan: string]
  gateOpened: [sessionId: string]
  gateSettled: [sessionId: string, requestId: string]
  gateCancelled: [sessionId: string, requestId: string]
  permissionOpened: [sessionId: string, request: PermissionRequest]
  sessionStatus: [sessionId: string, status: SessionStatus]
  userPrompted: [sessionId: string, auto?: true]
  turnEnded: [sessionId: string, facts: TurnFacts, finish: TurnFinish]
  parkedReplyEnded: [sessionId: string]
  backgroundAgentsEnded: [sessionId: string]
  stopRequested: [sessionId: string]
  runDetached: [sessionId: string]
  stopHoldChanged: [sessionId: string]
  steerSent: [sessionId: string, steer: RecoveredSteer]
  steerRecovered: [sessionId: string, steer: RecoveredSteer]
  steerTakenBack: [sessionId: string, clientMsgId: string]
  worktreeMoved: [sessionId: string, to: EnteredWorktree | null]
}

export class TurnEvents {
  private readonly subscribers: { [K in keyof TurnEventMap]: Array<(...args: TurnEventMap[K]) => void> } = {
    agentEvent: [],
    changePoint: [],
    reviewSignal: [],
    warmthChanged: [],
    exitPlanResolved: [],
    gateOpened: [],
    gateSettled: [],
    gateCancelled: [],
    permissionOpened: [],
    sessionStatus: [],
    userPrompted: [],
    turnEnded: [],
    parkedReplyEnded: [],
    backgroundAgentsEnded: [],
    stopRequested: [],
    runDetached: [],
    stopHoldChanged: [],
    steerSent: [],
    steerRecovered: [],
    steerTakenBack: [],
    worktreeMoved: []
  }

  public on<K extends keyof TurnEventMap>(event: K, handler: (...args: TurnEventMap[K]) => void): void {
    this.subscribers[event].push(handler)
  }

  public publish<K extends keyof TurnEventMap>(event: K, ...args: TurnEventMap[K]): void {
    for (const handler of this.subscribers[event]) handler(...args)
  }
}
