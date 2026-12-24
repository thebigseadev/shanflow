// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useSyncExternalStore } from 'react'
import type { UnpushedCommit } from '@shared/protocol'

export interface PushAsk {
  sessionId: string
  branch: string
  commits: UnpushedCommit[]
  onPushed?: () => void
}

let asked: PushAsk | null = null
const subs = new Set<() => void>()

function set(next: PushAsk | null): void {
  asked = next
  subs.forEach((f) => f())
}

export const askPush = (ask: PushAsk): void => set(ask)
export const dropPushAsk = (): void => {
  if (asked) set(null)
}

const subscribe = (f: () => void): (() => void) => {
  subs.add(f)
  return () => subs.delete(f)
}
const current = (): PushAsk | null => asked

export const settlePushAsk = (ask: PushAsk, pushed: boolean): void => {
  if (asked !== ask) return
  dropPushAsk()
  if (pushed) ask.onPushed?.()
}

export function usePushAsk(): PushAsk | null {
  return useSyncExternalStore(subscribe, current, current)
}
