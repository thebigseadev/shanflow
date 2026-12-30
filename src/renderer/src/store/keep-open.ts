// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StoreApi } from 'zustand'
import type { State } from './types'

export function keepOpen(
  store: Pick<StoreApi<State>, 'setState' | 'subscribe'>,
  keyOf: (s: State) => string | null | undefined,
  fresh: Partial<State>,
  openIn: (left: State) => Partial<State>
): void {
  const kept = new Map<string, Partial<State>>()
  store.subscribe((s, prev) => {
    if (s.activeId === prev.activeId && s.sessions === prev.sessions) return
    const key = keyOf(s)
    const left = keyOf(prev)
    if (key === left) return
    if (left) kept.set(left, openIn(prev))
    const back = key ? kept.get(key) : undefined
    if (left || back) store.setState({ ...fresh, ...back })
  })
}
