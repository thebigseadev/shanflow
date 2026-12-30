// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'
import type { ToolPush, ToolScope } from '@shared/protocol'

export type AppPush = Exclude<ToolPush, { kind: 'named' }>
type Listener = (push: AppPush) => void

const listeners = new Set<Listener>()

export function useToolPush(handler: Listener): void {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    const l: Listener = (p) => ref.current(p)
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])
}

export function startToolPush(onBound: (scope: ToolScope) => void, onNamed?: (name: string) => void): () => void {
  const off = window.api.onToolPush((p) => {
    if (p.kind === 'named') return onNamed?.(p.name)
    if (p.kind === 'bound') onBound(p.scope)
    for (const l of listeners) l(p)
  })
  void window.api.toolWindowReady()
  return off
}
