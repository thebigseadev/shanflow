// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { State } from './types'

export function forkPoint(s: Pick<State, 'threads'>, sessionId: string, itemId: string): string | undefined {
  const item = (s.threads[sessionId] ?? []).find((it) => it.id === itemId)
  if (item?.role === 'user') return item.checkpointUuid
  return item?.role === 'assistant' ? item.compact?.checkpointUuid : undefined
}
