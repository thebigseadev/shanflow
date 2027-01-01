// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionCard } from './actions'
import type { SentPageNote } from './browser-annotate'
import type { FileChange } from './changes'
import type { CompactFacts } from './compaction'
import type { SessionId } from './brand'
import type { AgentEngine, BaseEvent } from './domain'
import type { ModelReroute } from './engines'
import type { AgentQuestion, BoardReviewNote, InboundDelivery, MessageProvenance, QuestionAnswer, SendOutcome } from './messaging'
import type { ModelId, PermissionMode } from './models'
import type { FamilyRelation, StoredNestRecord, UserNest } from './nesting'
import type { FailureKind, TurnNotice } from './notice'
import type { GateCancelReason, PermissionAutoDenial, PermissionRequest, PlanRecord, PlanStep } from './permissions'
import type { TerminalOutputPart } from './terminal'
import type { TimelineGloss } from './time-machine'

export interface HistoryPage {
  items: HistoryItem[]
  truncatedBytes?: number
  droppedItems?: number
  missing?: true | 'gone'
}

export type HistoryItem =
  | {
      kind: 'user'
      id?: string
      text: string
      images?: string[]
      imageCount?: number
      attachedFiles?: string[]
      pastedSizes?: Record<string, number>
      pastedPaths?: Record<string, string>
      terminalOutput?: TerminalOutputPart[]
      pageNotes?: SentPageNote[]
      at?: number
      checkpointUuid?: string
      gloss?: TimelineGloss
      from?: MessageProvenance
      title?: string
      needsResponse?: boolean
      delivery?: InboundDelivery
      work?: ReplayedWork
      nest?: UserNest
      board?: BoardReviewNote
      answer?: QuestionAnswer
      commandsUnasked?: PermissionMode
      folderNotAdded?: true
    }
  | { kind: 'nest-record'; id?: string; record: StoredNestRecord }
  | { kind: 'wake'; id?: string; tasks: WakeTask[]; at?: number; work?: ReplayedWork }
  | { kind: 'assistant'; id?: string; text: string; at?: number; compact?: CompactFacts }
  | { kind: 'notice'; id?: string; notice: TurnNotice }
  | { kind: 'action'; id?: string; card: ActionCard; output: string; diff?: FileChange; sent?: SentMark }
  | { kind: 'plan'; id?: string; steps: PlanStep[] }
  | { kind: 'plan-decision'; id?: string; record: PlanRecord }
  | { kind: 'thinking'; id?: string; text: string; durationMs?: number }
  | {
      kind: 'question'
      id: string
      questions: AgentQuestion[]
      replied?: true
      answers?: string[][] | null
      at?: number
    }
  | { kind: 'carried'; id?: string; from: AgentEngine; entries: CarriedEntry[] }
  | SettledCard

export type SettledCard =
  | { kind: 'denied' | 'cancelled'; id: string; request: PermissionRequest; reason?: GateCancelReason | undefined }
  | { kind: 'auto-denied'; id: string; denial: PermissionAutoDenial }

export type CarriedEntry =
  | { kind: 'prompt' | 'answer' | 'summary'; text: string }
  | { kind: 'tool'; text: string; body?: string }
  | { kind: 'gap'; count: number; steps?: true }

export interface ReplayedWork {
  durationMs: number
  tokens: number
  model?: ModelId
  rerouted?: ModelReroute
}

export interface SentMark {
  at?: number
  trusted?: true
  relation?: FamilyRelation
  outcome?: SendOutcome
  sendId?: string
  targetId?: SessionId
  targetTitle?: string
}

export interface SubAgentMeta {
  model?: string
  tokens?: number
  durationMs?: number
  durationIsMessageSpan?: true
}

export type TaskStatus = 'pending' | 'running' | 'paused' | TaskEndStatus

export type TaskType = 'local_agent' | 'local_bash' | 'local_workflow' | 'remote_agent'

const TASK_TYPE_ALLOWLIST: Record<TaskType, true> = {
  local_agent: true,
  local_bash: true,
  local_workflow: true,
  remote_agent: true
}

export function isTaskType(value: string): value is TaskType {
  return Object.prototype.hasOwnProperty.call(TASK_TYPE_ALLOWLIST, value)
}

export type TaskEndStatus = 'completed' | 'failed' | 'stopped'

export type WakeKind = 'command' | 'agent' | 'workflow'

export interface WakeTask {
  taskId: string
  toolUseId?: string
  kind: WakeKind
  title: string
  status: TaskEndStatus
  durationMs?: number
  phases?: number
  agents?: number
  engine?: AgentEngine
  outputFile?: string
}

export interface TaskUsage {
  totalTokens: number
  toolUses: number
  durationMs: number
}

export type WorkflowAgentState = 'queued' | 'running' | 'done' | 'failed' | 'skipped'

export interface WorkflowAgentProgress {
  index: number
  label: string
  phaseIndex?: number
  phaseTitle: string
  agentId?: string
  state: WorkflowAgentState
  error?: string
  model?: string
  engine?: AgentEngine
  startedAt?: number
  promptPreview?: string
  tokens?: number
  toolCalls?: number
  durationMs?: number
  resultPreview?: string
  cached?: boolean
}

export interface TaskPatch {
  status?: TaskStatus
  description?: string
  endTime?: number
  totalPausedMs?: number
  error?: string
  isBackgrounded?: boolean
}

export type TaskEvent =
  | (BaseEvent & { type: 'subagent.text'; parentId: string; text: string; failure?: FailureKind })
  | (BaseEvent & {
      type: 'task.started'
      taskId: string
      toolUseId?: string
      description: string
      subagentType?: string
      taskType?: TaskType
      workflowName?: string
      prompt?: string
      skipTranscript?: boolean
      command?: string
      parentToolUseId?: string
      ownedBySubagent?: boolean
      commandGloss?: string
      stopsTurn?: boolean
      appRun?: boolean
      agentPath?: string
      startedAt?: number
      model?: ModelId
      engine?: AgentEngine
    })
  | (BaseEvent & { type: 'task.updated'; taskId: string; patch: TaskPatch })
  | (BaseEvent & {
      type: 'task.progress'
      taskId: string
      toolUseId?: string
      description: string
      subagentType?: string
      usage: TaskUsage
      lastToolName?: string
      summary?: string
      model?: ModelId
      workflowAgents?: WorkflowAgentProgress[]
    })
  | (BaseEvent & {
      type: 'task.notification'
      taskId: string
      toolUseId?: string
      status: TaskEndStatus
      outputFile: string
      summary: string
      usage?: TaskUsage
      skipTranscript?: boolean
    })
  | (BaseEvent & {
      type: 'workflow.plan'
      toolUseId: string
      name?: string
      description?: string
      phases: string[]
      phaseDetails?: string[]
      declared: boolean
      script?: string
    })
