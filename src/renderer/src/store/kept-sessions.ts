// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'

export function keptSessions(prev: Session[], fresh: Session[]): Session[] {
  const local = new Map(prev.map((x) => [x.id, x]))
  let same = prev.length === fresh.length
  const sessions = fresh.map((x, i) => {
    const was = local.get(x.id)
    const next = was ? { ...x, groupId: was.groupId, pinRank: was.pinRank } : x
    const kept = was && sameData(was, next) ? was : next
    if (kept !== prev[i]) same = false
    return kept
  })
  return same ? prev : sessions
}

function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  for (const k in x) if (!sameData(x[k], y[k])) return false
  for (const k in y) if (!(k in x) && y[k] !== undefined) return false
  return true
}
