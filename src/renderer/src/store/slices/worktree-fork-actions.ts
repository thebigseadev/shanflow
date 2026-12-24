// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, MoveToWorktreeResult, SessionId } from '@shared/protocol'
import { worktreeBranch } from '@shared/worktree-names'
import { trace } from '../../components/lib/trace'
import type { StoreGet, StoreSet } from './kit'
import { forkPoint } from '../fork-point'
import { turnHolds } from '../worktree-move'
import { sessionEngineOf } from '../context-window'
import { jumpOnNextSend } from './thread-snap'
import { api, quietly, refusalOf, withOne, type WorktreeRetry } from './worktree-shared'

const log = trace('store')

export interface WorktreeForkDraft {
  sessionId: SessionId
  beforePrompt: string | undefined
  engine: AgentEngine | null
  base: string | null
  carry: number | null
}

export function startForkImpl(set: StoreSet, get: StoreGet, sessionId: SessionId, itemId: string | null): void {
  const s = get()
  const session = s.sessions.find((x) => x.id === sessionId)
  const beforePrompt = itemId === null ? undefined : forkPoint(s, sessionId, itemId)
  if (!session || turnHolds(s, sessionId) || (itemId !== null && !beforePrompt)) return
  s.startWorktreeName(session.projectId)
  if (get().wtNaming !== session.projectId) return
  const draft: WorktreeForkDraft = { sessionId, beforePrompt, engine: null, base: s.branches[sessionId] ?? null, carry: null }
  set({ wtFork: draft })
  void Promise.all([quietly(() => api().gitBranch(sessionId)), quietly(() => api().changedFileCount(session.projectId, sessionId))]).then(
    ([base, carry]) => set((now) => (now.wtFork === draft ? { wtFork: { ...draft, base, carry } } : {}))
  )
}

export async function forkImpl(set: StoreSet, get: StoreGet, name: string, engine: AgentEngine): Promise<MoveToWorktreeResult> {
  const draft = { ...get().wtFork!, engine }
  const { sessionId, beforePrompt } = draft
  const { projectId } = get().sessions.find((x) => x.id === sessionId)!
  const to = engine === sessionEngineOf(get(), sessionId) ? undefined : engine
  log('fork', { sid: sessionId, at: beforePrompt ?? 'end', engine: to, worktree: name })
  set({ wtNaming: null, wtRetry: null, wtFork: null, wtMaking: { projectId, name, branch: worktreeBranch(null, name) } })
  const res = await api().forkToWorktree(sessionId, name, { beforePrompt, engine: to })
  if (!res.ok) {
    const retry: WorktreeRetry = { projectId, name, pick: null, error: refusalOf(res) }
    const reopen = !get().wtNaming && get().sessions.some((x) => x.id === sessionId)
    set({ wtMaking: null, ...(reopen ? { wtNaming: projectId, wtRetry: retry, wtFork: draft } : {}) })
    return res
  }
  const { worktree, session } = res
  set((s) => ({
    wtMaking: null,
    worktrees: { ...s.worktrees, [projectId]: withOne(s.worktrees[projectId], worktree) },
    sessions: [session, ...s.sessions.filter((x) => x.id !== session.id)],
    branches: { ...s.branches, [session.id]: worktree.branch },
    ...jumpOnNextSend(s, session.id)
  }))
  get().putOnTop(projectId, worktree.path)
  await get().openSession(session.id)
  return res
}
