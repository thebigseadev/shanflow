// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, ModelId, NearLimitWarning } from '@shared/protocol'
import type { NearLimitWarned } from '../../ports/near-limit-ledger'
import { limitWarning, type PlanWall } from './limit-reading'

const SAME_CYCLE_MS = 10 * 60_000

export function sameCycle(a: NearLimitWarning, b: NearLimitWarning): boolean {
  if (a.windowId !== b.windowId) return false
  return a.resetsAt === b.resetsAt || Math.abs(Date.parse(a.resetsAt) - Date.parse(b.resetsAt)) < SAME_CYCLE_MS
}

const WEEK_MS = 7 * 24 * 3_600_000

export const isStanding = ({ warning, at }: NearLimitWarned, now: number): boolean =>
  warning.resetsAt ? Date.parse(warning.resetsAt) > now : now - at < WEEK_MS

export const coversModel = (modelLabel: string | undefined, model: ModelId): boolean =>
  modelLabel === undefined || model.toLowerCase().includes(modelLabel.toLowerCase())

export const nearLimitFor = (entries: readonly NearLimitWarned[], engine: AgentEngine, model: ModelId, now: number): boolean =>
  entries.some((e) => e.warning.engine === engine && isStanding(e, now) && coversModel(e.warning.modelLabel, model))

export const resetIso = (at: number | undefined): string =>
  at === undefined ? '' : new Date(at < 1e12 ? at * 1000 : at).toISOString()

export function walledEntries(entries: readonly NearLimitWarned[], wall: PlanWall): NearLimitWarned[] {
  const own = entries.filter((e) => e.warning.engine === wall.engine)
  const ids = wall.windowIds === 'unresolved' ? [] : wall.windowIds
  const named = own.filter((e) => ids.includes(e.warning.windowId))
  if (named.length > 0) return named
  const at = resetIso(wall.resetsAt)
  const same = at ? own.filter((e) => sameCycle(e.warning, { ...e.warning, resetsAt: at })) : []
  return same.length === 1 ? same : []
}

export function unwarnedWall(wall: PlanWall, hit: readonly NearLimitWarned[], now: number): NearLimitWarned[] {
  const taken = new Set(hit.map((e) => e.warning.windowId))
  return (wall.unwarned ?? [])
    .filter((r) => !taken.has(r.windowId))
    .map((r) => ({ warning: limitWarning(wall.engine, r), at: now, answered: true }))
}
