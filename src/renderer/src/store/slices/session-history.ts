// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { State, ThreadItem } from '../types'
import {
  historyRead,
  keepShownIds,
  latestPlan,
  endPlans,
  planWaitsOnTask,
  stampReplayWork,
  type HistoryGap,
  type HistoryRead
} from '../thread-reconcile'
import { beganMidTurn, isLiveOnly, joinMidTurn, reconcile, tailSplice, TRANSCRIPT_ROLES } from '../history-merge'
import { refreshSubAgents } from './subagent-runs'
import { historyToThreadItems } from '../../thread/history-items'
import { nextId } from '../ids'
import { trace } from '../../components/lib/trace'
import type { StoreGet, StoreSet } from './kit'
import { showDueBrowser } from './browser'
import { advertisedWindow } from '../context-window'
import { without } from '../session-sweep'
import { turnRunning } from '../session-status'

const api = window.api
const log = trace('store')

type ReadOpts = { all: true } | { tail: true }

const reads = new Map<string, number>()

export const readingHistory = (id: string): boolean => !!reads.get(id)

function countRead(id: string, by: 1 | -1): void {
  reads.set(id, (reads.get(id) ?? 0) + by)
}

async function fetchHistoryItems(sessionId: string, opts?: ReadOpts): Promise<HistoryRead> {
  countRead(sessionId, 1)
  try {
    return historyRead(opts ? await api.getHistory(sessionId, opts) : await api.getHistory(sessionId))
  } finally {
    countRead(sessionId, -1)
  }
}

export async function fetchWorkflowAgentRun(sessionId: string, agentId: string): Promise<ThreadItem[]> {
  try {
    return historyToThreadItems(await api.getWorkflowAgentHistory(sessionId, agentId), nextId)
  } catch {
    return []
  }
}

export async function fetchSubAgentEffort(sessionId: string, agentId: string): Promise<string | undefined> {
  try {
    return await api.getSubAgentEffort(sessionId, agentId)
  } catch {
    return undefined
  }
}

function withGap(
  gaps: Record<string, HistoryGap>,
  id: string,
  gap: HistoryGap | null
): Record<string, HistoryGap> {
  if (gap) return { ...gaps, [id]: gap }
  const { [id]: _gone, ...rest } = gaps
  return rest
}

export type HistoryState = 'loaded' | 'owed' | 'error' | 'missing' | 'gone'

function enterSession(set: StoreSet, get: StoreGet, id: string): void {
  log('openSession', { sid: id })
  const switching = get().activeId !== id
  if (switching) {
    get().leaveTm()
    get().clearBranchChanges()
  }
  set({
    activeId: id,
    view: 'session',
    agentStack: [],
    magnify: null,
   
    changesScope: null,
    ...(switching ? { compareBase: null, reviewWalk: null, prReceipt: null } : {}),
    freshStop: {}
  })
  if (get().unseen[id]) set((s) => ({ unseen: { ...s.unseen, [id]: false } }))
  const session = get().sessions.find((s) => s.id === id)
  if (session) {
    set({ selectedProjectId: session.projectId, playgroundPicked: false })
    showDueBrowser(set, get, id)
  }
  api.resumeSession(id).catch(() => {})
  if (get().inbox[id]) set((s) => ({ inbox: { ...s.inbox, [id]: 0 } }))
  api.markRead(id).catch(() => {})
  get().loadChanges(id)
  api.gitBranch(id).then((b) => set((s) => ({ branches: { ...s.branches, [id]: b } })))
  if (!get().usage[id]) seedUsage(set, id)
}

function seedUsage(set: StoreSet, id: string): void {
  api.getUsage(id).then((u) => {
    if (!u) return
    set((s) =>
      s.usage[id]
        ? s
        : {
            usage: {
              ...s.usage,
              [id]: {
                ...u,
                contextWindow: u.contextWindow ?? advertisedWindow(s, id),
                costUsd: u.costUsd ?? 0,
                tokens: u.tokens ?? 0
              }
            }
          }
    )
  })
}

type Merge = (s: State, read: HistoryRead) => ThreadItem[] | undefined

function appliedRead(s: State, id: string, read: HistoryRead, thread: ThreadItem[]): Partial<State> {
  const running = turnRunning(s, id)
  const plan = running ? undefined : latestPlan(read.items)
  return {
    threads: { ...s.threads, [id]: endPlans(thread, running || planWaitsOnTask(thread, s, id)) },
    historyState: { ...s.historyState, [id]: running ? 'owed' : read.missing === 'gone' ? 'gone' : read.missing ? 'missing' : 'loaded' },
    historyGap: withGap(s.historyGap, id, read.gap),
    plans: plan ? { ...s.plans, [id]: plan } : s.plans,
    turnWork: { ...stampReplayWork(read.work, thread), ...s.turnWork }
  }
}

async function readHistory(set: StoreSet, id: string, merge: Merge, opts?: { all: true }): Promise<void> {
  try {
    const read = await fetchHistoryItems(id, opts)
    set((s) => {
      const thread = merge(s, read)
      return thread ? appliedRead(s, id, read, thread) : { historyState: { ...s.historyState, [id]: 'owed' } }
    })
  } catch (err) {
    log.error('history.err', { sid: id, err: String(err) })
    set((s) => ({ historyState: { ...s.historyState, [id]: 'error' } }))
  }
}

const joinReopened =
  (id: string): Merge =>
  (s, read) => {
    const prev = s.threads[id] ?? []
    const first = prev.find((it) => !isLiveOnly(it))
    if (!first || !beganMidTurn(first) || s.historyGap[id] || !turnRunning(s, id)) return undefined
    return joinMidTurn(prev, read.items)
  }

async function seedHistory(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  set((s) => ({ threads: { ...s.threads, [id]: s.threads[id] ?? [] }, historyState: without(s.historyState, id) }))
  await readHistory(set, id, (s, read) => {
    const prev = s.threads[id] ?? []
    return prev.some((it) => !isLiveOnly(it)) ? joinReopened(id)(s, read) : [...read.items, ...prev]
  }, get().historyAll[id] ? { all: true } : undefined)
  await refreshSubAgents(set, get, id)
}

const mergeEarlier =
  (id: string): Merge =>
  (s, read) => {
    const prev = s.threads[id] ?? []
    const first = prev.find((it) => !isLiveOnly(it))
    const next = keepShownIds(prev, read.items, isLiveOnly)
    if (!first) return [...next, ...prev]
    const at = next.findIndex((it) => it.id === first.id)
    return at > 0 ? [...next.slice(0, at), ...prev] : undefined
  }

const mergeReload =
  (id: string): Merge =>
  (s, read) => {
    if (s.unsending[id]) return undefined
    if (turnRunning(s, id)) return joinReopened(id)(s, read) ?? mergeEarlier(id)(s, read)
    const prev = s.threads[id] ?? []
    if (read.items.length === 0 && prev.some((it) => TRANSCRIPT_ROLES.has(it.role))) return undefined
    return reconcile(prev, read.items)
  }

async function reloadHistoryTail(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  log('reloadHistory', { sid: id, tail: true })
  let whole = false
  try {
    const read = await fetchHistoryItems(id, { tail: true })
    set((s) => {
      if (s.unsending[id] || turnRunning(s, id)) return { historyState: { ...s.historyState, [id]: 'owed' } }
      const at = tailSplice(s.threads[id] ?? [], read.items)
      if (!at) {
        whole = true
        return s
      }
      const thread = [...at.kept, ...reconcile(at.shown, at.read)]
      return { ...appliedRead(s, id, { ...read, gap: null }, thread), historyGap: s.historyGap }
    })
  } catch {
    whole = true
  }
  if (whole) return reloadHistoryImpl(set, get, id)
  await refreshSubAgents(set, get, id)
}

async function ensureHistory(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  if (get().historyState[id] === 'loaded') return
  if (!get().threads[id]?.length) return seedHistory(set, get, id)
  await get().reloadHistory(id)
}

async function openSessionImpl(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  enterSession(set, get, id)
  await ensureHistory(set, get, id)
}

async function reloadHistoryImpl(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  const all = !!get().historyAll[id]
  log('reloadHistory', { sid: id, all })
  await readHistory(set, id, mergeReload(id), all ? { all: true } : undefined)
  await refreshSubAgents(set, get, id)
}

async function loadFullHistoryImpl(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  set((s) => ({ historyAll: { ...s.historyAll, [id]: true } }))
  log('loadFullHistory', { sid: id })
  await readHistory(set, id, mergeReload(id), { all: true })
  await refreshSubAgents(set, get, id)
}

async function repairSessionImpl(set: StoreSet, get: StoreGet, id: string): Promise<number> {
  const fixed = await api.repairSession(id)
  if (fixed > 0 && get().threads[id] !== undefined) await get().reloadHistory(id)
  return fixed
}

export function historyActions(
  set: StoreSet,
  get: StoreGet
): {
  openSession(id: string): Promise<void>
  reloadHistory(id: string, opts?: { tail: true }): Promise<void>
  retryHistory(id: string): Promise<void>
  loadFullHistory(id: string): Promise<void>
  repairSession(id: string): Promise<number>
} {
  return {
    openSession: (id) => openSessionImpl(set, get, id),
    reloadHistory: (id, opts) => (opts?.tail ? reloadHistoryTail(set, get, id) : reloadHistoryImpl(set, get, id)),
    retryHistory: (id) => ensureHistory(set, get, id),
    loadFullHistory: (id) => loadFullHistoryImpl(set, get, id),
    repairSession: (id) => repairSessionImpl(set, get, id)
  }
}
