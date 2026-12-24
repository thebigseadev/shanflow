// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { AgentReport, PushPromptParams, StartTurnParams, SteerStopVerdict } from '../ports'
import type { CommandLedger } from './command-ledger'
import type { ItemIndex } from './item-index'
import type { KnownChildren } from './known-children'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { ServerRequest } from './server/protocol/ServerRequest'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'
import type { ServerRequestReply } from './server/rpc'
import type { CodexServerHandle } from './server/supervisor'
import type { ChildTurn } from './turn-frames'

export type CancelMode = 'stop' | 'kill' | 'lost' | 'finish'

export interface RequestsHost {
  readonly sessionId: string
  readonly cwd: string
  readonly items: ItemIndex
  readonly requestPermission: StartTurnParams['requestPermission']
  readonly askUserInput: StartTurnParams['askUserInput']
  readonly elicit?: StartTurnParams['elicit']
  readonly onAutoDenied?: StartTurnParams['onAutoDenied']
  emit(e: AgentEvent): void
  rootThreadId(): string | undefined
  generation(): number | undefined
  accepting(): boolean
  serverLive(): boolean
}

export interface RequestsPort {
  handle(req: ServerRequest): Promise<ServerRequestReply>
  observe(n: ServerNotification): boolean
  cancelAll(mode: CancelMode): void
  cancelThreads(threads: string[]): void
}

export interface SteerHost {
  readonly sessionId: string
  readonly cwd: string
  threadId(): string | undefined
  server(): CodexServerHandle | undefined
  codexTurnId(): Promise<string | undefined>
  steerable(): boolean
  emit(e: AgentEvent): void
}

export interface SteerPort {
  push(p: PushPromptParams): Promise<void>
  folded(clientId: string | null): string | undefined
  recoverOnStop(): SteerStopVerdict[]
  returnUnfolded(): SteerStopVerdict[]
}

export type SpawnItem = Extract<ThreadItem, { type: 'subAgentActivity' } | { type: 'collabAgentToolCall' }>

export interface SpawnInfo {
  readonly childThreadId: string
  readonly spawnerThreadId: string
  readonly atMs: number
  readonly item: SpawnItem
}

export interface SubAgentsHost {
  readonly sessionId: string
  readonly turnId: string
  readonly cwd: string
  readonly ledger: CommandLedger
  readonly known: KnownChildren
  rootThreadId(): string | undefined
  emit(e: AgentEvent): void
  server(): CodexServerHandle | undefined
  latched(): boolean
  liveChildTurns(): ChildTurn[]
  stopSubtree(threads: string[], turns: ChildTurn[]): Promise<void>
  reported(report: AgentReport): void
}

export interface SubAgentsPort {
  spawned(spawn: SpawnInfo): void
  reengaged(spawn: SpawnInfo): void
  parentFrame(n: ServerNotification): void
  childFrame(n: ServerNotification, threadId: string): void
  openCards(): string[]
  settleStopped(): void
  handOff(): void
  stop(taskId: string): Promise<void>
  dispose(): void
}

export interface RunFeatures {
  requests(host: RequestsHost): RequestsPort
  steer(host: SteerHost): SteerPort
  subAgents(host: SubAgentsHost): SubAgentsPort
}
