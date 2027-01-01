// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionRecords } from '../platform/kept-session-records'
import { tryRecords } from '../platform/try-records'

const changes = new Map<string, number>()
const changed = (agentSessionId: string): void => void changes.set(agentSessionId, rewindVersion(agentSessionId) + 1)

export const rewindVersion = (agentSessionId: string): number => changes.get(agentSessionId) ?? 0

export function recordRewindRoot(agentSessionId: string, deadRoot: string): void {
  if (!agentSessionId || !deadRoot) return
  tryRecords(sessionRecords(), 'rewind', (records) => {
    records.append('rewind', agentSessionId, { deadRoot })
    changed(agentSessionId)
  })
}

export function loadRewindRoots(agentSessionId: string): string[] {
  const kept = tryRecords(sessionRecords(), 'rewind', (records) => records.list('rewind', agentSessionId).records, [])
  const roots = (kept as Array<{ deadRoot?: unknown }>).map(({ deadRoot }) => deadRoot)
  return [...new Set(roots.filter((root): root is string => typeof root === 'string' && root !== ''))]
}

export function discardRewindRoots(agentSessionId: string): void {
  tryRecords(sessionRecords(), 'rewind', (records) => {
    if (!records.has('rewind', agentSessionId)) return
    records.delete('rewind', agentSessionId)
    changed(agentSessionId)
  })
}
