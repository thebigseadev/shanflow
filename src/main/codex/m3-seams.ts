// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEvent,
  AutoDenialApproval,
  EngineAccountKind,
  EngineAuth,
  EngineLimits,
  EngineLimitWindow,
  EngineRecheck,
  McpRosterRead,
  ModelReroute,
  PlanStep,
  PlanUsageSample,
  ReplayedWork
} from '@shared/protocol'
import type { DownloadState } from './availability'
import type { CodexAppsState } from './mcp/apps'
import type { McpToggleTarget } from './mcp/config-write'
import type { CodexMcpRosterView } from './mcp/roster'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { ModelReroutedNotification } from './server/protocol/v2/ModelReroutedNotification'
import type { ThreadTokenUsage } from './server/protocol/v2/ThreadTokenUsage'
import type { Turn } from './server/protocol/v2/Turn'
import type { CodexServerHandle } from './server/supervisor'

export interface EngineFeed {
  observe(n: ServerNotification, generation: number): void
  serverExited(generation: number): void
}

export interface ServerAccess {
  current(): CodexServerHandle | undefined
  ensure(): Promise<CodexServerHandle>
}

export interface AuthMonitor extends EngineFeed {
  snapshot(): EngineAuth
  onChange(listener: (auth: EngineAuth) => void): () => void
  check(recheck: EngineRecheck | undefined): Promise<EngineAuth>
  binaryChanged(): Promise<EngineAuth>
  reread(): Promise<EngineAuth>
  launchBinary(): string | undefined
  serverReady(handle: CodexServerHandle): void
  serverFailed(err: unknown): void
  catalogListed(count: number): void
  rejected(): void
  settled(): void
  download(state: DownloadState): void
}

export interface AuthCheckDeps {
  ensure(): Promise<CodexServerHandle>
  current(): CodexServerHandle | undefined
  recycle(): Promise<void>
  resetCooldown(): void
  readAccount(handle: CodexServerHandle): Promise<AccountRead>
  relistCatalog(handle: CodexServerHandle): Promise<number>
  idle(): boolean
  binarySetting(): string | undefined
  loginStamp(): string | undefined
  signingIn(): boolean
}

export type AccountRead =
  | { kind: 'signed-in'; account: Exclude<EngineAccountKind, 'google'>; plan?: string | undefined; email?: string | undefined }
  | { kind: 'signed-out' }
  | { kind: 'unknown'; error: string }

export interface RateLimitFeed extends EngineFeed {
  current(): EngineLimits | null
  read(): Promise<EngineLimits | null>
  onChange(listener: (limits: EngineLimits) => void): () => void
  onWall(listener: (windows: EngineLimitWindow[]) => void): () => void
  accountChanged(auth: EngineAuth): void
  forget(): void
  history(): PlanUsageSample[]
}

export interface McpRosterFeed extends EngineFeed {
  read(cwd: string, threadId?: string, read?: McpRosterRead): Promise<CodexMcpRosterView>
  setEnabled(cwd: string, target: McpToggleTarget, enabled: boolean, threadId?: string): Promise<void>
  onChange(listener: (view: CodexMcpRosterView) => void): () => void
  refreshApps(): Promise<CodexAppsState | undefined>
  heldApps(): CodexAppsState | undefined
}

export interface DeniedActionLedger extends EngineFeed {
  approve(reviewId: string, rootThreadId: string): Promise<AutoDenialApproval>
}

export interface TurnUsageMeterPort {
  update(usage: ThreadTokenUsage, reasoningShown: boolean): AgentEvent[]
  rerouted(n: ModelReroutedNotification): AgentEvent[]
  turnEnded(turn: Turn, threadId: string | undefined): ReplayedWork | undefined
  planned?(steps: PlanStep[], after: string | undefined, at: { threadId: string; turnId: string }): void
}

export interface TurnWorkRecord {
  codexTurnId: string
  tokens: number
  model?: string | undefined
  reroutedFrom?: string | undefined
  reroutedReason?: ModelReroute['reason'] | undefined
  contextTokens?: number | undefined
  contextWindow?: number | undefined
  threadTokens?: number | undefined
  at?: number | undefined
  sessionId?: string | undefined
  spend?: TurnSpend | undefined
  status?: 'interrupted' | 'failed' | undefined
  plan?: PlanStep[] | undefined
  planAfter?: string | undefined
}

export interface TurnSpend {
  input: number
  cachedInput: number
  output: number
}

export interface TurnWorkStore {
  record(agentSessionId: string, rec: TurnWorkRecord): void
  planned?(agentSessionId: string, rec: TurnWorkRecord): void
  running?(agentSessionId: string): Record<string, TurnWorkRecord>
  read(agentSessionId: string): Record<string, TurnWorkRecord>
  delete(agentSessionId: string): void
}

export interface CommandOutputSink {
  delta(itemId: string, delta: string): AgentEvent[]
  clock(itemId: string, startedAtMs: number, parentId?: string): AgentEvent[]
  settled(itemId: string): void
}
