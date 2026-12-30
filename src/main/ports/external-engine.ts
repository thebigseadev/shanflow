// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgyTerminalRun, AsideError, AsideQuestion, EngineAuth, EngineRecheck, ExternalEngine, ModelId, SupportedModel, TaskOutputTail, UnstoppedTask } from '@shared/protocol'
import type { AsideAnswer } from './agent-run'
import type { AsideStream } from './aside-fork'
import type { CarriedConversation } from './engine-carry'
import type { CarryText } from '../transcript'
import type { PtyCommand, SignInTerminal } from './pty'
import type { EngineLimitFeed } from './engine-limit-feed'
import type { SessionRemotePort, WarmFacts } from './session-remote'

export interface ExternalEnginePort {
  readonly engine: ExternalEngine
  modelEntries(): Promise<SupportedModel[]>
  defaultModel(): ModelId | undefined
  auth(recheck?: EngineRecheck): Promise<EngineAuth>
  onAuthChanged(listener: (auth: EngineAuth) => void): () => void
  install?(): Promise<EngineAuth>
  cancelInstall?(): void
  askAside?(sessionId: string, source: ResolvedAsideSource, ask: AsideQuestion, stream: AsideStream): Promise<AsideAnswer | AsideError | null>
  seedCarry?(frame: CarryText, cwd: string): Promise<CarriedConversation>
  readonly carryBytes?: number | undefined
  signInCommand?(run?: AgyTerminalRun): PtyCommand | undefined
  driveSignInTerminal?(run: AgyTerminalRun, term: SignInTerminal): void
  runsOwnCommands?(folders: readonly string[]): Promise<boolean>
  readonly limitFeed?: EngineLimitFeed | undefined
  readonly sessionRemote?: SessionRemotePort | undefined
  preWarm?(facts: WarmFacts): void
  dropSession(sessionId: string): void
  dispose(): Promise<void> | undefined
  backgroundAgents?(sessionId?: string): number
  endBackgroundAgents?(sessionId: string): Promise<void>
  backgroundCommandOutput?(sessionId: string, taskId: string): TaskOutputTail | undefined
  stopBackgroundCommand?(sessionId: string, taskId: string, endAll?: boolean): Promise<UnstoppedTask | undefined> | boolean
}

export type ResolvedAsideSource = EngineAsideSource & Pick<WarmFacts, 'cwd' | 'model' | 'thinking' | 'additionalDirectories'>
export type EngineAsideSource = ({ thread: string } | { cwd: string }) & { nextStepsOff?: boolean | undefined }
