// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, BranchInfo, CreateWorktreeResult, GroupId, MoveToWorktreeResult, ProjectId, ProjectWorktree, SessionId, WorktreeBranchPick } from '@shared/protocol'
import { worktreeBranch } from '@shared/worktree-names'
import type { EventHandlers, Slice } from './kit'
import { forkImpl, startForkImpl, type WorktreeForkDraft } from './worktree-fork-actions'
import { countMoveImpl, moveImpl, startMoveImpl } from './worktree-move-actions'
import type { MoveDraft } from '../worktree-move'
import { api, quietly, refusalOf, withOne, type WorktreeRetry } from './worktree-shared'
import { usage } from '../../usage'

export { nameUsed, type WorktreeRetry } from './worktree-shared'

export type NewPlace =
  | { projectId: ProjectId; kind: 'group'; groupId: GroupId }
  | { projectId: ProjectId; kind: 'worktree'; path: string }

export interface GitInfo {
  isGit: boolean
  gitElsewhere?: boolean | undefined
  branch: string | null
  branches: BranchInfo[]
}

export interface WorktreeSlice {
  worktrees: Record<string, ProjectWorktree[]>
  wtNaming: ProjectId | null
  wtRetry: WorktreeRetry | null
  wtMaking: { projectId: ProjectId; name: string; branch: string } | null
  newPlace: NewPlace | null
  wtMove: MoveDraft | null
  wtFork: WorktreeForkDraft | null
  gitInfo: Record<string, GitInfo>

  loadWorktrees(): Promise<void>
  loadGitInfo(projectId: ProjectId): Promise<void>
  startWorktreeName(projectId: ProjectId): void
  endWorktreeName(): void
  createWorktree(projectId: ProjectId, name: string, pick?: WorktreeBranchPick | null): Promise<CreateWorktreeResult>
  startMoveToWorktree(sessionId: SessionId): void
  recountMove(): void
  moveToWorktree(sessionId: SessionId, name: string): Promise<MoveToWorktreeResult>
  startForkToWorktree(sessionId: SessionId, itemId?: string | null): void
  forkToWorktree(name: string, engine: AgentEngine): Promise<MoveToWorktreeResult>
  removeWorktree(projectId: ProjectId, path: string): Promise<void>
  openNewIn(place: NewPlace): void
  openReviewScoped(sessionId: string, base: string): void
}

export const createWorktreeSlice: Slice<WorktreeSlice> = (set, get) => ({
  worktrees: {},
  wtNaming: null,
  wtRetry: null,
  wtMaking: null,
  newPlace: null,
  wtMove: null,
  wtFork: null,
  gitInfo: {},

  async loadGitInfo(projectId) {
    const info = await quietly(() => api().getWorktreeSetup(projectId))
    if (info) {
      const git: GitInfo = { isGit: info.isGit, gitElsewhere: info.gitElsewhere, branch: info.currentBranch, branches: info.branches }
      set((s) => ({ gitInfo: { ...s.gitInfo, [projectId]: git } }))
    }
  },

  async loadWorktrees() {
    const entries = await Promise.all(
      get().projects.map(async (p) => [p.id, (await quietly(() => api().listWorktrees(p.id))) ?? []] as const)
    )
    set({ worktrees: Object.fromEntries(entries) })
  },

  startWorktreeName(projectId) {
    if (get().wtMaking?.projectId === projectId) return
    set((s) => ({ wtNaming: projectId, expanded: { ...s.expanded, [projectId]: true } }))
    void get().loadGitInfo(projectId)
  },

  endWorktreeName() {
    set({ wtNaming: null, wtRetry: null, wtMove: null, wtFork: null })
  },

  async createWorktree(projectId, name, pick) {
    set({ wtNaming: null, wtRetry: null, wtMaking: { projectId, name, branch: worktreeBranch(pick, name) } })
    const res = await api().createWorktree(projectId, name, pick ?? undefined)
    if (!res.ok) {
      const retry: WorktreeRetry = { projectId, name, pick: pick ?? null, error: refusalOf(res) }
      set((s) => ({ wtMaking: null, ...(s.wtNaming ? {} : { wtNaming: projectId, wtRetry: retry }) }))
      return res
    }
    const { worktree } = res
    usage.count('worktree.created')
    set((s) => ({ wtMaking: null, worktrees: { ...s.worktrees, [projectId]: withOne(s.worktrees[projectId], worktree) } }))
    const s = get()
    s.putOnTop(projectId, worktree.path)
    s.openNewIn({ projectId, kind: 'worktree', path: worktree.path })
    return res
  },

  startMoveToWorktree: (sessionId) => startMoveImpl(set, get, sessionId),
  recountMove: () => countMoveImpl(set, get),
  moveToWorktree: (sessionId, name) => moveImpl(set, get, sessionId, name),
  startForkToWorktree: (sessionId, itemId = null) => startForkImpl(set, get, sessionId, itemId),
  forkToWorktree: (name, engine) => forkImpl(set, get, name, engine),

  async removeWorktree(projectId, path) {
    await api().removeWorktree(projectId, path)
    set((s) => ({
      worktrees: { ...s.worktrees, [projectId]: (s.worktrees[projectId] ?? []).filter((w) => w.path !== path) },
      projects: s.projects.map((p) => (p.id === projectId && p.groupOrder ? { ...p, groupOrder: p.groupOrder.filter((id) => id !== path) } : p)),
      ...(s.newPlace?.kind === 'worktree' && s.newPlace.path === path ? { newPlace: null } : {})
    }))
    void get().refreshSessions()
  },

  openNewIn(place) {
    get().openNew()
    set({ newPlace: place, selectedProjectId: place.projectId, playgroundPicked: false })
  },

  openReviewScoped(sessionId, base) {
    get().setCompareBase(sessionId, base)
    void get().openReview()
  }
})

export const worktreeEvents: EventHandlers<'worktrees.changed'> = {
  'worktrees.changed': (set, _get, e) => {
    set((s) => ({ worktrees: { ...s.worktrees, [e.projectId]: e.worktrees } }))
  }
}
