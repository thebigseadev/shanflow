// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChangesSummary } from '@shared/protocol'
import type { TurnChangesScope } from '../types'
import { reconcileSummary } from '../../components/changes/reconcileSummary'
import { updateAction } from '../helpers'
import { readingFile } from './changes-place'
import { commitCarryOf } from './commit-carry'
import { trace } from '../../components/lib/trace'
import type { EventHandlers, Slice, StoreGet } from './kit'

const api = window.api
const log = trace('store')

const changeTimers = new Map<string, ReturnType<typeof setTimeout>>()

export function clearChangeTimer(sid: string): void {
  const t = changeTimers.get(sid)
  if (t) clearTimeout(t)
  changeTimers.delete(sid)
}

function debouncedLoadChanges(get: StoreGet, sid: string): void {
  const existing = changeTimers.get(sid)
  if (existing) clearTimeout(existing)
  changeTimers.set(
    sid,
    setTimeout(() => {
      changeTimers.delete(sid)
      if (get().activeId === sid) get().loadChanges(sid)
    }, 250)
  )
}

export interface ReviewSlice {
  changes: Record<string, ChangesSummary>
  changesScope: TurnChangesScope | null
  compareBase: { sessionId: string; base: string; branch?: string } | null
  reviewReadingPath: string | null

  setReviewReadingPath(path: string | null): void
  setCompareBase(sessionId: string, base: string | null, branch?: string): void
  openReviewWindow(): Promise<void>
  loadChanges(sessionId: string): Promise<void>
  scopeChangesToTurn(scope: TurnChangesScope): void
  clearChangesScope(): void
}

export const createReviewSlice: Slice<ReviewSlice> = (set, get) => ({
  changes: {},
  changesScope: null,
  compareBase: null,
  reviewReadingPath: null,

  setReviewReadingPath: (reviewReadingPath) => set({ reviewReadingPath }),

  setCompareBase: (sessionId, base, branch) => {
    log('setCompareBase', { sid: sessionId, base, branch })
    const cur = get().compareBase
    if (cur?.sessionId !== sessionId || cur.base !== base || cur.branch !== branch) get().clearBranchChanges()
    set({ compareBase: base == null ? null : branch ? { sessionId, base, branch } : { sessionId, base } })
  },

  async openReviewWindow() {
    const s = get()
    const id = s.activeId
    if (!id) return
    const path = s.tmOn ? null : readingFile(s)
    const file = s.changes[id]?.files.find((f) => f.path === path)?.path
    log('openReviewWindow', { sid: id, file })
    const carry = commitCarryOf(s, id)
    s.leaveTm()
    s.hideChanges()
    await api.openReviewWindow(id, file, carry)
  },

  async loadChanges(sessionId) {
    try {
      const changes = await api.getChanges(sessionId)
      log('loadChanges', { sid: sessionId, files: changes.files.length })
      set((s) => {
        const merged = reconcileSummary(s.changes[sessionId], changes)
        return merged === s.changes[sessionId] ? s : { changes: { ...s.changes, [sessionId]: merged } }
      })
    } catch (err) {
      log.warn('loadChanges.err', { sid: sessionId, err: String(err) })
    }
  },

  scopeChangesToTurn(scope) {
    const s = get()
    log('scopeChangesToTurn', { sid: scope.sessionId, files: scope.files })
    set({ changesScope: scope })
    s.showChanges()
    void s.loadChanges(scope.sessionId).then(() => {
      const cur = get()
      if (cur.changesScope !== scope || !scope.checkpointUuid || cur.tmOn) return
      const files = cur.changes[scope.sessionId]?.files
      if (!files || files.some((f) => scope.paths.includes(f.path))) return
      log('scopeChangesToTurn.gone', { sid: scope.sessionId })
      set({ changesScope: null })
      cur.openTmPointForTurn(scope.checkpointUuid)
    })
  },
  clearChangesScope: () => set({ changesScope: null })
})

export const reviewEvents: EventHandlers<'diff.ready' | 'changes.dirty'> = {
  'diff.ready': (set, get, e) => {
    const sid = e.sessionId
    updateAction(set, sid, e.actionId, { fn: (it) => ({ ...it, diff: e.change }) })
    const pid = get().sessions.find((x) => x.id === sid)?.projectId
    if (pid) get().noteRecentFile(pid, e.change.path, 'edited')
    if (get().activeId === sid) debouncedLoadChanges(get, sid)
  },

  'changes.dirty': (_set, get, e) => {
    const sid = e.sessionId
    if (get().activeId === sid) debouncedLoadChanges(get, sid)
  }
}
