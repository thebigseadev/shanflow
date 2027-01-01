// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StoreApi } from 'zustand'
import { isTaskLive } from '../tasks/task-status'
import { isLiveOnly } from './history-merge'
import { dropWhere } from './session-sweep'
import { turnRunning } from './session-status'
import { readingHistory } from './slices/session-history'
import type { State, ThreadItem } from './types'

const KEPT = 8

const atWork = (s: State, id: string): boolean =>
  turnRunning(s, id) || s.externalRunning.has(id) || Object.values(s.tasks[id] ?? {}).some(isTaskLive)

function mayGo(it: ThreadItem): boolean {
  if (it.role === 'permission')
    return it.status === 'allowed' || (it.status === 'denied' && !!it.request.toolUseId && !it.request.agentId)
  if (it.role === 'question') return it.status === 'answered'
  if (it.role !== 'note') return false
  const { note } = it
  return note.kind === 'memory' || (note.kind === 'hook' && note.event === 'SessionStart' && note.outcome === 'ok')
}

const holds = (it: ThreadItem): boolean => (it.role === 'notice' && !!it.unsaved) || (isLiveOnly(it) && !mayGo(it))

const staysLoaded = (s: State, id: string): boolean =>
  atWork(s, id) || !!s.unsending[id] || readingHistory(id) || s.threads[id]!.some(holds)

function unloaded(s: State, ids: ReadonlySet<string>): Partial<State> {
  const gone = (id: string): boolean => ids.has(id)
  return {
    threads: dropWhere(s.threads, gone),
    historyState: dropWhere(s.historyState, gone),
    historyGap: dropWhere(s.historyGap, gone),
    subAgentRuns: dropWhere(s.subAgentRuns, gone)
  }
}

export function unloadOldThreads(store: StoreApi<State>): void {
  let opened: string[] = []
  store.subscribe((s, was) => {
    const { activeId } = s
    if (!activeId || activeId === was.activeId) return
    opened = [activeId, ...opened.filter((id) => id !== activeId && s.threads[id])]
    const byLastOpened = [...new Set([...opened, ...Object.keys(s.threads)])]
    const old = new Set(byLastOpened.slice(KEPT).filter((id) => !staysLoaded(s, id)))
    if (old.size > 0) store.setState((now) => unloaded(now, old))
  })
}
