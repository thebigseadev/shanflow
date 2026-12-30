// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEngine,
  AtRiskEntry,
  IsolationSetup,
  ProjectId,
  PromptFile,
  PromptImage,
  Session,
  SessionStatus,
  SubAgentMeta,
  TimelineGloss
} from '@shared/protocol'
import type { ComposerDoc, HeldFile, State, ThreadItem, View } from '../types'
import type { StoreApi } from 'zustand'
import type { HistoryGap } from '../thread-reconcile'
import { returnToComposer } from '../composer-return'
import { forgetSessions } from '../forget-sessions'
import { draftsOf } from '../saved-drafts'
import { keptIds } from '../kept-ids'
import { nestedUnder } from '../nesting'
import { trace } from '../../components/lib/trace'
import { answered } from './folder-trust'
import type { Slice, StoreSet } from './kit'
import { listedInPinned } from '../pins'
import { pinActions, type PinActions } from './pins'
import { historyActions, type HistoryState } from './session-history'
import { applyBurnRosterImpl, applyPresenceImpl, applyWarmthImpl } from './session-presence'
import {
  adoptTitleFromPromptImpl,
  forkActiveImpl,
  forkBeforeImpl,
  refreshSessionsImpl,
  startSessionImpl,
  warmNewSessionImpl
} from './session-lifecycle'

const api = window.api
const log = trace('store')

export interface NewCaps {
  projectId: string
  skillsOff?: string[] | undefined
  mcpOff: string[]
}

export interface SessionsSlice extends PinActions {
  sessions: Session[]
  view: View
  activeId: string | null
  lastSessionId: string | null
  statuses: Record<string, SessionStatus>
  localStatusAt: Record<string, number>
  unseen: Record<string, boolean>
  externalRunning: Set<string>
  presenceLit: Record<string, true>
  atRiskRoster: AtRiskEntry[]
  offline: Record<string, boolean>
  everWarm: Set<string>
  branches: Record<string, string | null>
  historyState: Record<string, HistoryState>
  historyGap: Record<string, HistoryGap>
  historyAll: Record<string, true>
  threads: Record<string, ThreadItem[]>
  glossBuffer: Record<string, TimelineGloss>
  subAgentRuns: Record<string, Record<string, ThreadItem[]>>
  subAgentMeta: Record<string, Record<string, SubAgentMeta>>
  newDirs: string[]
  newCaps: NewCaps | null
  forking: boolean

  renameSession(id: string, title: string): Promise<void>
  addSessionDir(id: string, path?: string): Promise<void>
  removeSessionDir(id: string, dir: string): Promise<void>
  addNewDir(): Promise<void>
  removeNewDir(dir: string): void
  setNewCaps(projectId: string, patch: Partial<Omit<NewCaps, 'projectId'>>): void
  exportSession(id: string): Promise<void>
  archiveSession(id: string): Promise<void>
  restoreSession(id: string): Promise<void>
  deleteSessions(ids: string[], withWorktrees?: boolean): Promise<void>
  repairSession(id: string): Promise<number>
  openNew(): void
  openHistory(): void
  openFromHistory(id: string): Promise<void>
  openSession(id: string): Promise<void>
  reloadHistory(id: string, opts?: { tail: true }): Promise<void>
  retryHistory(id: string): Promise<void>
  loadFullHistory(id: string): Promise<void>
  applyPresence(runningAgentSessionIds: string[]): void
  applyBurnRoster(roster: AtRiskEntry[]): void
  applyWarmth(warmSessionIds: string[] | undefined): void
  refreshSessions(): Promise<void>
  startSession(
    projectId: ProjectId,
    prompt: string,
    opts?: {
      isolation?: IsolationSetup | undefined
      images?: PromptImage[] | undefined
      files?: PromptFile[] | undefined
      held?: HeldFile[] | undefined
      doc?: ComposerDoc | undefined
      engine?: AgentEngine | undefined
    }
  ): Promise<void>
  warmNewSession(projectId: string): void
  adoptTitleFromPrompt(id: string, text: string): void
  forkBefore(sessionId: string, itemId: string | null, engine?: AgentEngine): Promise<void>
  forkActive(engine?: AgentEngine): Promise<void>
}

function setExtraDirs(set: StoreSet, id: string, dirs: string[]): void {
  set((s) => ({
    sessions: s.sessions.map((x) => {
      if (x.id !== id) return x
      const { extraDirs: _, ...rest } = x
      return dirs.length ? { ...rest, extraDirs: dirs } : rest
    })
  }))
}

function trackLastSession(store: StoreApi<State>): null {
  let current: string | null = null
  let before: string | null = null
  store.subscribe(({ activeId, lastSessionId }) => {
    if (activeId && activeId !== current) [before, current] = [current, activeId]
    const last = activeId ? before : current
    if (last !== lastSessionId) store.setState({ lastSessionId: last })
  })
  return null
}

export const createSessionsSlice: Slice<SessionsSlice> = (set, get, store) => ({
  sessions: [],
  view: 'new',
  activeId: null,
  lastSessionId: trackLastSession(store),
  statuses: {},
  localStatusAt: {},
  unseen: keptIds(store, 'unseenSessions', (s) => s.unseen),
  externalRunning: new Set(),
  presenceLit: {},
  atRiskRoster: [],
  offline: {},
  everWarm: new Set(),
  branches: {},
  historyState: {},
  historyGap: {},
  historyAll: {},
  threads: {},
  glossBuffer: {},
  subAgentRuns: {},
  subAgentMeta: {},
  newDirs: [],
  newCaps: null,
  forking: false,

  async renameSession(id, title) {
    if (!title.trim()) return
    await api.renameSession(id, title.trim())
    set((s) => ({
      sessions: s.sessions.map((x) =>
        x.id === id ? { ...x, title: title.trim(), customTitle: true } : x
      )
    }))
  },

  addSessionDir: async (id, path) => {
    const added = await api.addSessionDir(id, path)
    if (added && (!added.ask || (await answered(get, added.ask)))) setExtraDirs(set, id, added.dirs)
    else if (added && path) returnToComposer(get, id, { text: `/add-dir ${path}` })
  },
  removeSessionDir: async (id, dir) => setExtraDirs(set, id, await api.removeSessionDir(id, dir)),
  addNewDir: async () => {
    const dir = await api.pickFolder()
    const ask = dir && (await api.askNewSessionFolder(dir))
    if (dir && (!ask || (await answered(get, ask)))) set((s) => ({ newDirs: [...new Set([...s.newDirs, dir])] }))
  },
  removeNewDir: (dir) => set((s) => ({ newDirs: s.newDirs.filter((d) => d !== dir) })),
  setNewCaps: (projectId, patch) =>
    set((s) => ({ newCaps: { ...(s.newCaps?.projectId === projectId ? s.newCaps : { projectId, mcpOff: [] }), ...patch } })),
  exportSession: async (id) => {
    log('exportSession', { sid: id, saved: !!(await api.exportSession(id)) })
  },

  async archiveSession(id) {
    const family = get().sessions.filter((x) => x.id === id || x.parentId === id)
    const ids = new Set<string>(family.map((x) => x.id))
    await api.archiveSession(id)
    const archivedAt = Date.now()
    forgetSessions(set, get, ids, (s) => ({
      ...draftsOf(s),
      archivedSessions: [...s.archivedSessions.filter((x) => !ids.has(x.id)), ...family.map((x) => ({ ...x, archived: true, archivedAt, pinRank: undefined }))]
    }))
  },

  restoreSession: async (id) => {
    log('restoreSession', { sid: id })
    await api.unarchiveSession(id)
    set((s) => {
      const back = s.archivedSessions.filter((x) => x.id === id || x.parentId === id)
      if (back.length === 0) return s
      const ids = new Set(back.map((x) => x.id))
      const live = back.map(({ archivedAt: _filed, ...x }) => ({ ...x, archived: false }))
      return {
        archivedSessions: s.archivedSessions.filter((x) => !ids.has(x.id)),
        sessions: [...s.sessions.filter((x) => !ids.has(x.id)), ...live]
      }
    })
  },

  async deleteSessions(ids, withWorktrees = false) {
    const gone = new Set<string>([...ids, ...nestedUnder(get(), ids).map((x) => x.id)])
    await api.deleteSessions(ids, withWorktrees)
    forgetSessions(set, get, gone, (s) => ({ archivedSessions: s.archivedSessions.filter((x) => !gone.has(x.id)) }))
  },

  openNew() {
    log('openNew')
    set({ view: 'new', activeId: null, agentStack: [], magnify: null, changesScope: null, newPlace: null })
  },

  openHistory() {
    set({ view: 'history', activeId: null, agentStack: [], magnify: null, changesScope: null })
  },

  async openFromHistory(id) {
    const session = get().sessions.find((s) => s.id === id)
    if (session && !listedInPinned(get().sessions).has(id)) set((s) => ({ expanded: { ...s.expanded, [session.projectId]: true } }))
    await get().openSession(id)
  },

  ...pinActions(set),
  ...historyActions(set, get),
  applyPresence: (ids) => applyPresenceImpl(set, get, ids),
  applyBurnRoster: (roster) => applyBurnRosterImpl(set, roster),
  applyWarmth: (warmSessionIds) => applyWarmthImpl(set, get, warmSessionIds),
  refreshSessions: () => refreshSessionsImpl(set, get),
  warmNewSession: (projectId) => warmNewSessionImpl(projectId, get),
  adoptTitleFromPrompt: (id, text) => adoptTitleFromPromptImpl(set, id, text),
  startSession: (projectId, prompt, opts) => startSessionImpl(set, get, { projectId, prompt, opts }),
  forkBefore: (sessionId, itemId, engine) => forkBeforeImpl(set, get, { id: sessionId, itemId }, engine),
  forkActive: (engine) => forkActiveImpl(set, get, engine)
})

export { sessionsEvents } from './session-events'
