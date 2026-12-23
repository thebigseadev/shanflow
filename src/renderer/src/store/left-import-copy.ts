// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StoreApi } from 'zustand'
import type { State } from './types'

export function relistOnLeavingCopy(store: Pick<StoreApi<State>, 'subscribe'>): void {
  store.subscribe((s, was) => {
    if (s.activeId !== was.activeId && was.sessions.find((x) => x.id === was.activeId)?.importedFrom) void s.refreshSessions()
  })
}
