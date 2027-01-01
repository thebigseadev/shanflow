// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { State } from './types'

export function without<T>(rec: Record<string, T>, sid: string): Record<string, T> {
  if (!(sid in rec)) return rec
  const { [sid]: _gone, ...rest } = rec
  return rest
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype

export function dropWhere<T>(rec: Record<string, T>, gone: (k: string) => boolean): Record<string, T> {
  const all = Object.entries(rec)
  const kept = all.filter(([k]) => !gone(k))
  return kept.length === all.length ? rec : Object.fromEntries(kept)
}

export function sweepSessionRecords(s: State, ids: ReadonlySet<string>): Partial<State> {
  const swept: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(s)) {
    if (!isRecord(value)) continue
    const kept = dropWhere(value, (k) => ids.has(k))
    if (kept !== value) swept[key] = kept
  }
  const items = [...ids].flatMap((id) => s.threads[id] ?? [])
  const itemIds = new Set(items.map((it) => it.id))
  const uuids = new Set(items.flatMap((it) => (it as { checkpointUuid?: string }).checkpointUuid ?? []))
  const running = [...s.externalRunning].filter((id) => !ids.has(id))
  return {
    ...(swept as Partial<State>),
    externalRunning: running.length === s.externalRunning.size ? s.externalRunning : new Set(running),
    turnWork: dropWhere(s.turnWork, (k) => itemIds.has(k)),
    glossBuffer: dropWhere(s.glossBuffer, (k) => uuids.has(k)),
    chatHistory: dropWhere(s.chatHistory, (k) => k.split('::').some((id) => ids.has(id)))
  }
}
