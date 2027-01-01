// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AppSettings } from '@shared/protocol'
import type { AppToolHost, FolderTrusted, SavedValues, SessionRecords, SettledEntry } from '../ports'
import type { ProcessTable } from '../platform/process-table'
import type { LimitHistoryStore } from '../stats/weekly-limit-history'
import type { AgyProfile } from './acp/agy-profile'
import type { AcpAuthDeps } from './acp/auth'
import type { FileExists } from './acp/locate'
import type { McpWaitTimings } from './acp/mcp-wait'
import type { SpawnAgy } from './acp/process'
import type { AcpRemoteDeps } from './acp/remote'
import type { AcpRunDeps } from './acp/run'
import type { AcpSessionsDeps } from './acp/sessions'

export interface AcpOverrides {
  spawn?: SpawnAgy | undefined
  exists?: FileExists | undefined
  profile?: AgyProfile | undefined
  sessions?: Partial<AcpSessionsDeps> | undefined
  run?: Partial<AcpRunDeps> | undefined
  auth?: Partial<AcpAuthDeps> | undefined
  remote?: Pick<AcpRemoteDeps, 'commandMs'> | undefined
  updateIdleMs?: number | undefined
  mcpWait?: McpWaitTimings | undefined
}

export interface AntigravityEngineDeps {
  userData: string
  sessionRecords: SessionRecords
  savedValues: SavedValues
  packaged: boolean
  appVersion: string
  env: NodeJS.ProcessEnv
  appTools?: AppToolHost | undefined
  answeredQuestions?: ((agentSessionId: string) => SettledEntry[]) | undefined
  limitHistory?: LimitHistoryStore | undefined
  folderTrusted: FolderTrusted
  processTable?: ProcessTable | undefined
  platformName?: NodeJS.Platform | undefined
  overrides?: AcpOverrides | undefined
}
