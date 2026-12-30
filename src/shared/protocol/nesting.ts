// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CodeReviewOpenFinding } from './code-review'
import type { FireReason, ScheduleId, ScheduleNote } from './schedule'
import type { SessionId } from './brand'
import type { AgentEngine, BaseEvent, WorktreeFacts } from './domain'
import type { ModelId, PermissionMode, ThinkingMode } from './models'
import type { ClaudeRefusal } from './notice'

export type NestKind = 'task' | 'review'

export type FamilyRelation = 'child' | 'parent'

export type ReviewTarget =
  | { kind: 'uncommitted' }
  | { kind: 'base-branch'; branch: string }
  | { kind: 'commit'; sha: string }

export type StartFolder = 'here' | 'worktree'

export interface StartSetup {
  engine: AgentEngine
  model?: ModelId | undefined
  effort?: ThinkingMode | undefined
  folder: StartFolder
  mode: PermissionMode
}

export type EngineUnavailableReason = 'missing' | 'signed-out' | 'limit'

export interface StartProposal {
  index: number
  title: string
  kind: NestKind
  brief: string
  target?: ReviewTarget | undefined
  plan: StartSetup
  worktreeBranch?: string | undefined
  worktreeName?: string | undefined
  unavailable?: { engine: AgentEngine; reason: EngineUnavailableReason } | undefined
}

export type StartChoice = 'start' | 'here' | 'decline'

export interface StartAnswer {
  index: number
  choice: StartChoice
  setup?: StartSetup | undefined
}

export interface StartRecord {
  index: number
  title: string
  verb: 'started' | 'here' | 'not-started'
  childId?: SessionId | undefined
  engine?: AgentEngine | undefined
  access?: string | undefined
}

export type ChildOutcome =
  | { kind: 'finished' }
  | { kind: 'stopped' }
  | { kind: 'failed' }
  | { kind: 'limit'; resetsAt?: number | undefined }
  | { kind: 'signed-out'; reason?: ClaudeRefusal | undefined }

export interface ChildReportRow {
  childId: SessionId
  title: string
  engine: AgentEngine
  outcome: ChildOutcome
  gist: string
  findings?: CodeReviewOpenFinding[] | undefined
  report?: number | undefined
  sent?: ChildSend | undefined
  worktree?: ChildWorktree | undefined
  running?: string[] | undefined
}

export interface ChildWorktree extends Omit<WorktreeFacts, 'branchOnlyCommits' | 'otherRepos'> {
  branch: string
  path: string
}

export interface ChildSend {
  subject?: string | undefined
  needsResponse?: true | undefined
}

export type UserNest =
  | { kind: 'brief'; parentId: SessionId; parentTitle: string; task: NestKind }
  | { kind: 'report'; rows: ChildReportRow[] }
  | {
      kind: 'scheduled'
      taskId: ScheduleId
      taskName: string
      scheduledFor: number
      reason: FireReason
      repeat: boolean
    }

export type NestRecord =
  | { kind: 'reported'; at: number; peerId: SessionId; peerTitle: string }
  | { kind: 'report-waits'; at: number; count: number }
  | { kind: 'detached-child'; at: number; peerId: SessionId; peerTitle: string }
  | { kind: 'detached-from'; at: number; peerId: SessionId; peerTitle: string }
  | { kind: 'schedule'; at: number; note: ScheduleNote }

export type StoredNestRecord = Exclude<NestRecord, { kind: 'report-waits' }>

export interface NestingApi {
  answerStartSessions(requestId: string, answers: StartAnswer[]): Promise<void>
  detachSession(childId: string): Promise<void>
}

export type NestingEvent =
  | (BaseEvent & { type: 'start.proposed'; requestId: string; tasks: StartProposal[] })
  | (BaseEvent & { type: 'start.decided'; requestId: string; record: StartRecord })
  | (BaseEvent & { type: 'nest.record'; record: NestRecord })
