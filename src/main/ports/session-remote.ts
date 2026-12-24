// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RemoteSyncStatus } from '@shared/protocol'
import type { StartTurnParams } from './agent-run'

export type RemoteOpenFacts = Pick<StartTurnParams, 'sessionId' | 'cwd' | 'forkedFolderNote' | 'additionalDirectories' | 'model' | 'thinking' | 'permissionMode' | 'nextStepsOff' | 'chromeExtension' | 'board' | 'compactAt'> & { resume: string }

export type WarmFacts = Omit<RemoteOpenFacts, 'resume'> & Pick<StartTurnParams, 'codexSkillsOff' | 'network'> & { resume?: string | undefined }

export interface ForeignSessionTurn {
  sessionId: string
  turnId: string
}

export interface SessionRemotePort {
  status(sessionId: string): RemoteSyncStatus
  start(facts: RemoteOpenFacts): Promise<RemoteSyncStatus>
  stop(sessionId: string): Promise<RemoteSyncStatus>
  onStatus(listener: (sessionId: string, status: RemoteSyncStatus) => void): () => void
  onForeignTurn(listener: (turn: ForeignSessionTurn) => boolean): () => void
}
