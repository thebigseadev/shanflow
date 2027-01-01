// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionEvent } from './actions'
import type { PlanUsage } from './analytics'
import type { BoardEvent } from './board'
import type { BrowserEvent, ChromeExtensionStatus, ExtensionAskEvent } from './browser'
import type { ComputerUseEvent } from './computer-use'
import type { DictationEvent } from './dictation'
import type { ChangesEvent } from './changes'
import type { CommandsEvent } from './commands'
import type { AsideEvent } from './asides'
import type { CompactionEvent } from './compaction'
import type { AtRiskEntry, NearLimitWarning } from './cost'
import type { BaseEvent, SessionStatus } from './domain'
import type { EngineAuth, EngineLimits, ModelReroute } from './engines'
import type { QuitFacts, UpdateSheetView, UpdateState } from './app-release'
import type { ReplayedWork, TaskEvent, WakeTask } from './history'
import type { ElicitationEvent } from './mcp-elicitation'
import type { MessagingEvent } from './messaging'
import type { ModelId, PermissionMode } from './models'
import type { NestingEvent } from './nesting'
import type { AuthReason, FailureKind, IgnoredSetting } from './notice'
import type { ScheduleEvent } from './schedule'
import type { NoteEvent } from './notes'
import type { PluginsEvent } from './plugins'
import type { PermissionEvent } from './permissions'
import type { PhoneEvent } from './phone'
import type { RemoteSyncEvent, RemoteSyncStatus } from './remote-sync'
import type { RequestsEvent } from './requests'
import type { SessionMapEvent } from './session-map'
import type { PromptImage, SteerTraits } from './session-options'
import type { ProviderStatus } from './settings'
import type { SmartRunEvent } from './terminal'
import type { TimelineEvent } from './time-machine'
import type { ToolWindowsEvent } from './tool-windows'
import type { WorktreeEvent } from './worktree-api'

export type SessionEvent =
  | (BaseEvent & { type: 'turn.started'; turnId: string; wake?: WakeTask[]; steerTraits?: SteerTraits; commandsUnasked?: PermissionMode; folderNotAdded?: true; startedAt?: number })
  | (BaseEvent & { type: 'assistant.delta'; turnId: string; text: string; itemId?: string; offset?: number })
  | (BaseEvent & { type: 'assistant.partial'; turnId: string; text: string; itemId: string })
  | (BaseEvent & {
      type: 'thinking'
      turnId: string
      text: string
      durationMs?: number
      parentId?: string
      itemId?: string
    })
  | (BaseEvent & {
      type: 'turn.completed'
      turnId: string
      willContinue?: boolean
      checkpointUuid?: string
    })
  | (BaseEvent & { type: 'turn.work'; turnId: string; promptId?: string; work: ReplayedWork; fallback?: true })
  | (BaseEvent & { type: 'tokens'; turnId: string; tokens: number })
  | (BaseEvent & { type: 'thinking.tokens'; turnId: string; tokens: number; itemId?: string })
  | (BaseEvent & { type: 'thinking.delta'; turnId: string; text: string; itemId?: string })
  | (BaseEvent & { type: 'api.retry'; attempt: number; maxRetries: number; delayMs: number; resetsAt?: number })
  | (BaseEvent & { type: 'api.requesting' })
  | (BaseEvent & { type: 'turn.interrupted'; turnId: string; itemId?: string; checkpointUuid?: string; unsaved?: true })
  | (BaseEvent & { type: 'turn.unsend'; turnId: string; unsent: boolean })
  | (BaseEvent & { type: 'steer.folded'; clientMsgId: string; promptId?: string })
  | (BaseEvent & { type: 'steer.returned'; clientMsgId: string })
  | (BaseEvent & { type: 'prompt.sent'; clientMsgId: string; text: string; receipt: 'started' | 'steered' | 'queued'; imageCount?: number; images?: PromptImage[] | undefined })
  | (BaseEvent & {
      type: 'turn.error'
      turnId: string
      message: string
      failure: FailureKind
      codes?: string | undefined
      authReason?: AuthReason | undefined
      checkpointUuid?: string
      unsaved?: true
      planLimit?: true
      itemId?: string
    })
  | (BaseEvent & { type: 'assistant.retracted'; turnId: string })
  | (BaseEvent & { type: 'limit.autoContinued'; at: number; clientMsgId: string; text: string })
  | (BaseEvent & { type: 'conversation.reset' })
  | (BaseEvent & { type: 'conversation.renewed'; itemId: string })
  | (BaseEvent & {
      type: 'status'
      status: SessionStatus
      ask?: string | undefined
      atRest?: true | undefined
    })
  | (BaseEvent & { type: 'attention.open' })
  | (BaseEvent & { type: 'settings.ignored'; settings: IgnoredSetting[] })
  | (BaseEvent & { type: 'turn.notice'; failed: boolean; text: string; about?: 'images' })
  | (BaseEvent & {
      type: 'usage'
      contextTokens?: number
      contextWindow?: number
      percentage?: number
      autoCompactAt?: number
      costUsd?: number
      tokens?: number
      coldWriteTokens?: number
      ranModel?: ModelId
      ranOnFallback?: boolean
      rerouted?: ModelReroute
    })

export type AppShellEvent =
  | { type: 'presence'; runningAgentSessionIds: string[]; atRisk?: AtRiskEntry[]; warmSessionIds?: string[] }
  | { type: 'transcript.changed'; agentSessionId: string }
  | { type: 'sessions.refreshed' }
  | { type: 'project.scanned'; projectId: string }
  | { type: 'quit.sheet'; facts: QuitFacts }
  | { type: 'settings.open'; tab: 'general' }
  | {
      type: 'rate.limit'
      status: 'allowed' | 'allowed_warning' | 'rejected'
      utilization?: number
      resetsAt?: number
      limitType?: string
      overage?: boolean
    }
  | { type: 'auth.status'; authenticating: boolean; error?: string }
  | { type: 'plan.usage'; usage: PlanUsage }
  | { type: 'plan.nearLimit'; warning: NearLimitWarning }
  | { type: 'plan.nearLimitLeft'; windowIds: string[] }
  | { type: 'engine.auth'; auth: EngineAuth }
  | { type: 'engine.limits'; limits: EngineLimits }
  | { type: 'providers.changed'; providers: ProviderStatus[] }
  | { type: 'codex.remote'; status: RemoteSyncStatus }
  | { type: 'chromeExtension.status'; status: ChromeExtensionStatus }
  | { type: 'mcp.rosterChanged' }
  | { type: 'update.state'; state: UpdateState | null }
  | { type: 'update.sheet'; view: UpdateSheetView; running: string }

export type AgentEvent =
  | SessionEvent
  | AppShellEvent
  | CompactionEvent
  | ActionEvent
  | TaskEvent
  | MessagingEvent
  | NestingEvent
  | ScheduleEvent
  | BoardEvent
  | SessionMapEvent
  | RequestsEvent
  | NoteEvent
  | PermissionEvent
  | ElicitationEvent
  | ChangesEvent
  | WorktreeEvent
  | TimelineEvent
  | SmartRunEvent
  | CommandsEvent
  | PluginsEvent
  | PhoneEvent
  | RemoteSyncEvent
  | BrowserEvent
  | ExtensionAskEvent
  | ComputerUseEvent
  | ToolWindowsEvent
  | AsideEvent
  | DictationEvent
