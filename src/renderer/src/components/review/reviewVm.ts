// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryVM } from '../../review/history/historyModel'
import type {
  BranchChanges,
  BranchInfo,
  ChangesSummary,
  CreatedRequest,
  CreatedRequests,
  DiffIgnore,
  DiffLayout,
  DiffScope,
  FileChange,
  MdView,
  PrDraft,
  PrParticipant,
  RecapMode,
  SessionWorktree,
  VcsState
} from '@shared/protocol'
import type { LastTurnChanges, ReviewScope } from '../changes/ScopeChip'
import type { CommitReceipt } from './reviewLogic'
import type { PushFlow } from '../changes/push/usePushFlow'
import type { ReaderOpts } from '../../review/ReaderSettingsMenu'
import type { ReaderFindings } from '../../review/readerFindings'

export interface DockHeadVM {
  activeId: string | null
  worktree: SessionWorktree | null
  changes: ChangesSummary | undefined
  branchChanges: BranchChanges | null
  activeSummary: ChangesSummary | null
  files: FileChange[]
  revScope: ReviewScope
  setRevScope: (s: ReviewScope) => void
  readOnly?: boolean | undefined
  lastTurn?: LastTurnChanges | null
  turnScoped?: boolean
  scopeToLastTurn?: () => void
  toggleTm: () => void
  history?: HistoryVM | undefined
}

export interface ReviewVM extends DockHeadVM {
  turnRunning: boolean

  layout: DiffLayout
  scope: DiffScope
  mdView: MdView
  ignore: DiffIgnore
  readerOpts: ReaderOpts
  toggleReaderOpt: (k: keyof ReaderOpts) => void

  vcs: VcsState | null
  pushOpen: boolean
  push: PushFlow
  included: Set<string>
  dockOpen: boolean
  prOpen: boolean
  newSinceCommitOpen: number
  message: string
  draftBusy: boolean
  commitBusy: boolean
  prBusy: boolean
  prDraftBusy: boolean
  commitFlash: string | null
  commitError: string | null
  committed: CommitReceipt | null
  lastCommit: CommitReceipt | null
  prReceipt: CreatedRequest | null
  createdRequests?: CreatedRequests | undefined
  branches: BranchInfo[] | null
  participants: PrParticipant[] | null

  tmOn: boolean
  branchScoped: boolean
  workingFiles: FileChange[]
  selected: FileChange | undefined
  startAt?: { path: string; change: number } | null
  findings?: ReaderFindings | undefined
  unlisted?: string | null
  selectedPaths: string[]
  buildNote: { kept: string; leftOut: string } | null
  emptyLine: string | null
  notice: string | null

  showBack: boolean
  canPopOut: boolean

  setLayoutPersist: (l: DiffLayout) => void
  setScopePersist: (s: DiffScope) => void
  setMdViewPersist: (v: MdView) => void
  setIgnorePersist: (i: DiffIgnore) => void
  setPushOpen: (open: boolean) => void
  setMessage: (v: string) => void
  openReviewWindow: () => void
  setAllIncluded: (all: boolean) => void
  toggleInclude: (path: string) => void
  excludeFiles: (paths: string[]) => void
  trackFiles: (paths: string[]) => void
  openFile?: ((path: string, line: number) => void) | undefined
  openDock: (open: boolean) => void
  setPrOpen: (pr: boolean) => void
  refreshCommitDock: () => void
  onDraft: () => void
  onCommit: (thenPush: boolean) => void | Promise<void>
  doCreatePr: (draft: PrDraft) => void
  loadBranches: () => void
  loadParticipants: () => void
  generatePr: (base?: string) => Promise<{ title: string; body: string } | null>
  back: () => void
  selectFile: (f: FileChange) => void
  saveRecapMode: (mode: RecapMode) => void
}

export type CommitVM = Pick<
  ReviewVM,
  | 'activeId'
  | 'prReceipt'
  | 'createdRequests'
  | 'worktree'
  | 'turnRunning'
  | 'vcs'
  | 'pushOpen'
  | 'push'
  | 'included'
  | 'dockOpen'
  | 'prOpen'
  | 'newSinceCommitOpen'
  | 'message'
  | 'draftBusy'
  | 'commitBusy'
  | 'prBusy'
  | 'prDraftBusy'
  | 'commitFlash'
  | 'commitError'
  | 'lastCommit'
  | 'branches'
  | 'participants'
  | 'workingFiles'
  | 'selectedPaths'
  | 'buildNote'
  | 'setPushOpen'
  | 'setMessage'
  | 'openDock'
  | 'setPrOpen'
  | 'refreshCommitDock'
  | 'onDraft'
  | 'onCommit'
  | 'doCreatePr'
  | 'loadBranches'
  | 'loadParticipants'
  | 'generatePr'
>
