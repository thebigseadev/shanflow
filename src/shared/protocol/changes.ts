// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { DiffLine } from './actions'
import type { BaseEvent, SessionWorktree } from './domain'
import type { FileContent } from './file-viewer'
import type { CreatedRequest } from './requests'
import type { DiffIgnore, DiffLayout, DiffScope, MdView } from './settings'

export type ChangeType = 'M' | 'A' | 'D' | 'N' | 'R'

export interface FileChange {
  path: string
  fileName: string
  dir: string
  changeType: ChangeType
  conflicted?: boolean
  outside?: boolean
  oldPath?: string
  additions: number
  deletions: number
  binary?: boolean
  sizeDelta?: number
  truncated?: boolean
  unreadable?: boolean
  hunks: DiffLine[]
}

export interface ChangesSummary {
  files: FileChange[]
  additions: number
  deletions: number
  isGit: boolean
  unreadable?: boolean
  gitElsewhere?: boolean
}

export interface BranchInfo {
  name: string
  isDefault: boolean
  current: boolean
  lastCommitAt: number
  remote?: boolean
}

export interface GitCommit {
  hash: string
  parent: string | null
  subject: string
  body: string
  author: string
  at: number
  path?: string
  oldPath?: string
}

export interface GitLogPage {
  commits: GitCommit[]
  more: boolean
}

export type FileVsBranch =
  | {
      kind: 'diff'
      file: FileChange
      tip: string
      onBranch: boolean
      text: string | null
    }
  | { kind: 'failed'; message: string }

export interface BranchChanges {
  summary: ChangesSummary
  base: string
  mergeBase: string | null
  reason?: 'unknown-ref' | 'no-merge-base'
}

export type RecapMode = 'brief' | 'files' | 'technical'

export interface RecapResult {
  text: string
  costUsd: number
}

export interface UnpushedCommit {
  hash: string
  subject: string
  at: number
}

export interface VcsState {
  git: boolean
  remote: boolean
  gh: boolean
  gitlab?: boolean
  branch: string | null
  unpushed: UnpushedCommit[]
  head: string | null
}

export type VcsActionResult =
  | { kind: 'ok' }
  | { kind: 'refused'; reason: 'turn-running' | 'session-gone' }
  | { kind: 'failed'; message: string }

export type CreatePrResult = VcsActionResult | { kind: 'ok'; request: CreatedRequest }

export type PushReason =
  | 'ssh-key-refused'
  | 'ssh-passphrase'
  | 'host-key-unknown'
  | 'https-auth'
  | 'no-access'
  | 'behind'
  | 'pull-conflict'
  | 'hook-rejected'
  | 'no-remote'
  | 'detached'
  | 'offline'
  | 'other'

export type PushFix =
  | 'retry'
  | 'use-https'
  | 'add-ssh-key'
  | 'pull-and-push'
  | 'paste-token'
  | 'enter-passphrase'
  | 'trust-host'
  | 'github-sign-in'
  | 'publish-github'
  | 'create-branch'

export interface PushHostKey {
  host: string
  type: string
  fingerprint: string
  published: boolean
}

export interface PushFailure {
  reason: PushReason
  fixes: PushFix[]
  remote: string
  url?: string
  httpsUrl?: string
  keyPath?: string
  hostKey?: PushHostKey
  detail?: string
  retried?: boolean
  repoName?: string
}

export type PushResult =
  | { kind: 'ok' }
  | { kind: 'refused'; reason: 'turn-running' | 'session-gone' }
  | { kind: 'failed'; failure: PushFailure }

export type PushFixRequest =
  | { fix: 'use-https' }
  | { fix: 'add-ssh-key' }
  | { fix: 'pull-and-push' }
  | { fix: 'paste-token'; username: string; token: string; remember: boolean }
  | { fix: 'enter-passphrase'; passphrase: string }
  | { fix: 'trust-host'; fingerprint: string }
  | { fix: 'github-sign-in' }
  | { fix: 'github-sign-in-wait' }
  | { fix: 'github-sign-in-cancel' }
  | { fix: 'publish-github'; name: string; private: boolean }
  | { fix: 'create-branch'; name: string }

export type PushFixResult =
  | PushResult
  | { kind: 'ssh-key'; publicKey: string; url: string }
  | { kind: 'device-code'; code: string; url: string }
  | { kind: 'signed-in' }
  | { kind: 'cancelled' }

export interface PrParticipant {
  login: string
  name?: string
}

export interface PrDraft {
  title: string
  body: string
  draft: boolean
  base?: string
  reviewers?: string[]
  assignees?: string[]
}

export interface ReviewChanges {
  sessionId: string
  projectName: string
  sessionTitle: string
  root: string
  summary: ChangesSummary
  vcs: VcsState
  turnRunning: boolean
  worktree?: SessionWorktree | undefined
  file?: string | undefined
  carry?: CommitCarry | undefined
}

export interface CommitCarry {
  message: string
  excluded: string[]
  open: boolean
}

export interface ChangesApi {
  getChanges(sessionId: string): Promise<ChangesSummary>
  gitBranch(sessionId: string): Promise<string | null>
  listBranches(sessionId: string): Promise<BranchInfo[]>
  getBranchChanges(sessionId: string, base: string): Promise<BranchChanges>
  getBranchTipChanges(sessionId: string, branch: string, base: string): Promise<BranchChanges>
  recapChanges(sessionId: string, mode: RecapMode): Promise<RecapResult | null>
  watchChanges(sessionId: string): Promise<void>
  unwatchChanges(sessionId: string): Promise<void>
  gitLog(sessionId: string, skip: number): Promise<GitLogPage>
  readFileAtRef(sessionId: string, ref: string, path: string): Promise<string | null>
  gitCommitChanges(sessionId: string, hash: string): Promise<ChangesSummary>
  gitFileLog(path: string, skip: number): Promise<GitLogPage>
  listBranchesAt(path: string): Promise<BranchInfo[]>
  diffFileWithBranch(path: string, branch: string): Promise<FileVsBranch>
}

export interface VcsApi {
  probeVcsCapabilities(sessionId: string): Promise<VcsState>
  draftCommitMessage(sessionId: string, paths: string[]): Promise<{ message: string; costUsd: number } | null>
  draftPr(sessionId: string, base?: string): Promise<{ title: string; body: string; costUsd: number } | null>
  listPrParticipants(sessionId: string): Promise<PrParticipant[]>
  trackFiles(sessionId: string, paths: string[]): Promise<VcsActionResult>
  ignoreFiles(sessionId: string, paths: string[]): Promise<VcsActionResult>
  commitChanges(sessionId: string, paths: string[], message: string): Promise<VcsActionResult>
  pushBranch(sessionId: string): Promise<PushResult>
  runPushFix(sessionId: string, req: PushFixRequest): Promise<PushFixResult>
  createPr(sessionId: string, draft: PrDraft): Promise<CreatePrResult>
}

export interface ReviewApi {
  openReviewWindow(sessionId: string, file?: string, carry?: CommitCarry): Promise<void>
  reviewWindowReady(): Promise<void>
  readReviewFile(sessionId: string, relPath: string): Promise<FileContent>
  saveReviewViewPrefs(prefs: {
    layout?: DiffLayout
    scope?: DiffScope
    mdView?: MdView
    recapMode?: RecapMode
    ignore?: DiffIgnore
  }): Promise<void>
  onReviewChanges(handler: (payload: ReviewChanges) => void): () => void
}

export type ChangesEvent =
  BaseEvent & { type: 'changes.dirty' }
