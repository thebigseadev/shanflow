// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, HistoryItem, HistoryPage, UsageSnapshot } from '@shared/protocol'
import type { RewindPlan } from '../history/history'

export type Awaitable<T> = T | Promise<T>

export interface DiscoveredSession {
  agentSessionId: string
  title: string
  lastActiveAt: number
  createdAt: number
  renamed: boolean
  /** Older transcripts this one replaced when the conversation was rewound or continued. */
  supersedes?: string[] | undefined
}

export interface ExternalSession extends DiscoveredSession {
  engine: AgentEngine
  model?: string | undefined
  /** Set when the thread is only a copy of a Claude transcript that is still on disk. */
  copyOfClaude?: boolean | undefined
}

export type ForkFate = { kind: 'forked'; agentSessionId: string } | { kind: 'fresh' }
export type RewindFate = { kind: 'reverted' } | ForkFate

export interface HistoryReadOpts {
  all?: boolean
  tail?: boolean
}

export interface TranscriptStore {
  discoverSessions(projectPath: string): DiscoveredSession[]
  getHistory(projectPath: string, agentSessionId: string, opts?: HistoryReadOpts): Awaitable<HistoryPage>
  getWorkflowAgentHistory(projectPath: string, ownerAgentSessionId: string, agentId: string): HistoryItem[]
  subAgentEffort(projectPath: string, ownerAgentSessionId: string, agentId: string): string | undefined
  subAgentDroppedTokens(projectPath: string, ownerAgentSessionId: string, agentId: string): number
  latestUsage(projectPath: string, agentSessionId: string): Awaitable<UsageSnapshot | null>
  repairTranscript(projectPath: string, agentSessionId: string): number
  moveTranscript(fromPath: string, toPath: string, agentSessionId: string): boolean
  transcriptExists(projectPath: string, agentSessionId: string): boolean
  deleteTranscript(projectPath: string, agentSessionId: string): Awaitable<boolean>
  renameAgentSession(agentSessionId: string, title: string, projectPath: string): Promise<void>
  replayFrames(projectPath: string, agentSessionId: string): ReadonlyArray<unknown>
  replayPromptFrames(projectPath: string, agentSessionId: string): ReadonlyArray<unknown>
  forkBefore(agentSessionId: string, anchor: string | undefined, projectPath: string): Promise<ForkFate>
  recordRewind(projectPath: string, agentSessionId: string, promptCheckpointUuid: string): boolean
  planRewind(projectPath: string, agentSessionId: string, promptCheckpointUuid: string): RewindPlan | undefined
  recordRewindRoots(agentSessionId: string, roots: readonly string[]): void
  resumeAtForRewind(projectPath: string, agentSessionId: string): string | undefined
  warmChain?(projectPath: string, agentSessionId: string): Promise<void>
  archiveAgentSession?(projectPath: string, agentSessionId: string): Promise<void>
  unarchiveAgentSession?(projectPath: string, agentSessionId: string): Promise<void>
  rewindBefore?(agentSessionId: string, anchor: string, projectPath: string): Promise<RewindFate>
  discoverExternal?(projectPath: string, opts: { mayStart: boolean }): Promise<ExternalSession[] | null>
  watchExternal?(onSession: (agentSessionId: string, cwd: string) => void): () => void
}
