// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgyTerminalRun, AsideQuestion, EngineAuth, EngineRecheck, ExternalEngine, SupportedModel } from '@shared/protocol'
import type { AsideAnswer } from './agent-run'
import type { AsideStream } from './aside-fork'
import type { CarriedConversation } from './engine-carry'
import type { CarryText } from '../transcript'
import type { PtyCommand, SignInTerminal } from './pty'
import type { EngineLimitFeed } from './engine-limit-feed'
import type { SessionRemotePort } from './session-remote'
import type { NativeHome } from '../session/native-home'

export interface ExternalEnginePort {
  readonly engine: ExternalEngine
  modelEntries(): Promise<SupportedModel[]>
  auth(recheck?: EngineRecheck): Promise<EngineAuth>
  onAuthChanged(listener: (auth: EngineAuth) => void): () => void
  install?(): Promise<EngineAuth>
  cancelInstall?(): void
  askAside?(sessionId: string, source: EngineAsideSource, ask: AsideQuestion, stream: AsideStream): Promise<AsideAnswer | null>
  seedCarry?(frame: CarryText, cwd: string): Promise<CarriedConversation>
  signInCommand?(run?: AgyTerminalRun): PtyCommand | undefined
  driveSignInTerminal?(run: AgyTerminalRun, term: SignInTerminal): void
  readonly limitFeed?: EngineLimitFeed | undefined
  readonly sessionRemote?: SessionRemotePort | undefined
  /** The engine's own transcript file and resume command for a session, when it has them. */
  nativeHome?(agentSessionId: string): NativeHome
  dropSession(sessionId: string): void
  dispose(): Promise<void> | undefined
}

export type EngineAsideSource = ({ thread: string } | { cwd: string }) & { nextStepsOff?: boolean | undefined }
