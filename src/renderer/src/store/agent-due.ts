// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StoreApi } from 'zustand'
import { openPanel } from './panel-places'
import { popoverHeld } from './popover'
import { showDueBrowser } from './slices/browser'
import type { State } from './types'

function showDue(store: Pick<StoreApi<State>, 'getState' | 'setState'>): void {
  const { activeId, termDue } = store.getState()
  if (termDue) store.setState({ termDue: null })
  if (termDue?.sessionId === activeId) store.getState().revealAgentTerminal(termDue!.sessionId, termDue!.terminalId)
  if (activeId) showDueBrowser(store.setState, store.getState, activeId)
}

export function bindAgentDue(store: Pick<StoreApi<State>, 'getState' | 'setState' | 'subscribe'>): void {
  let beside = openPanel(store.getState())?.tool
  let closed = false
  let settling = false
  const settle = (): void => {
    const now = store.getState()
    const [was, due] = [beside, closed]
    beside = openPanel(now)?.tool
    settling = closed = false
    if (!due) return
    if (was !== beside) store.setState({ termDue: null })
    else if (!popoverHeld(now)) showDue(store)
  }
  store.subscribe((s, prev) => {
    if (s.activeId === prev.activeId && popoverHeld(prev) && !popoverHeld(s)) closed = true
    if (settling || (!closed && openPanel(s)?.tool === beside)) return
    settling = true
    queueMicrotask(settle)
  })
}
