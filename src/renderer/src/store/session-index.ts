// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'

const indexes = new WeakMap<readonly Session[], Map<string, Session>>()

export function sessionById(sessions: readonly Session[], id: string): Session | undefined {
  let index = indexes.get(sessions)
  if (!index) indexes.set(sessions, (index = new Map(sessions.map((s) => [s.id, s]))))
  return index.get(id)
}

const titled = new WeakMap<readonly Session[], Map<string, Session | null>>()

export function sessionTitled(sessions: readonly Session[], title: string): Session | null | undefined {
  let index = titled.get(sessions)
  if (!index) {
    titled.set(sessions, (index = new Map()))
    for (const s of sessions) index.set(s.title, index.has(s.title) ? null : s)
  }
  return index.get(title)
}
