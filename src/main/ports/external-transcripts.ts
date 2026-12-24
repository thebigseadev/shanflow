// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryItem, HistoryPage, UsageSnapshot } from '@shared/protocol'
import type { ExternalSession, ForkFate, HistoryReadOpts, RewindFate } from './transcript-store'

export interface ExternalTranscripts {
  getHistory(agentSessionId: string, opts?: HistoryReadOpts): Promise<HistoryPage>
  rename(agentSessionId: string, title: string): Promise<void>
  archive(agentSessionId: string): Promise<void>
  unarchive(agentSessionId: string): Promise<void>
  delete(agentSessionId: string): Promise<boolean>
  latestUsage(agentSessionId: string): Promise<UsageSnapshot | null>
  forkBefore?(agentSessionId: string, anchor: string | undefined): Promise<ForkFate>
  rewindBefore?(agentSessionId: string, anchor: string): Promise<RewindFate>
  discoverLocal?(projectPath: string): ExternalSession[]
  discoverExternal?(projectPath: string, opts: { mayStart: boolean }): Promise<ExternalSession[] | null>
  watchExternal?(onSession: (agentSessionId: string, cwd: string) => void): () => void
  isWorkflowAgent?(agentSessionId: string): boolean
  workflowAgentHistory?(agentSessionId: string, agentId: string): HistoryItem[]
  subAgentEffort?(agentSessionId: string, agentId: string): Promise<string | undefined>
}
