// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AsideAsk, AsideLookup } from '@shared/protocol'
import type { AsideAnswer, ReviveRunParams } from './agent-run'

export type AsideForkParams = Pick<
  ReviveRunParams,
  | 'sessionId'
  | 'sessionName'
  | 'cwd'
  | 'forkedFolderNote'
  | 'model'
  | 'provider'
  | 'thinking'
  | 'resumeAt'
  | 'disallowedMcpTools'
  | 'rejectedMcpjson'
  | 'connectorsOff'
  | 'chrome'
  | 'chromeExtension'
  | 'nextStepsOff'
  | 'board'
  | 'expectedMcpServers'
  | 'spawnEnv'
  | 'enableWorkflows'
  | 'enableFileCheckpointing'
  | 'additionalDirectories'
  | 'extraDirs'
  | 'skills'
  | 'outputStyle'
  | 'fastMode'
  | 'appTools'
  | 'checkDiagram'
> & { resume?: string | undefined }

export interface AsideStream {
  signal: AbortSignal
  onDelta(text: string): void
  onTokens(tokens: number): void
  onLookup(lookup: AsideLookup): void
  approveWeb(lookup: AsideLookup): Promise<boolean>
}

export interface AsideFork {
  readonly ready: Promise<void>
  readonly closed: boolean
  ask(ask: AsideAsk, stream: AsideStream): Promise<AsideAnswer | null>
  close(): void
}
