// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionMode } from '@shared/protocol'
import { sessionRecords } from '../platform/kept-session-records'
import { tryRecords } from '../platform/try-records'

export interface PlanDecisionEntry {
  toolUseId: string
  mode: PermissionMode
  resolution: 'auto' | 'approved'
  at: number
}

export function recordPlanDecision(agentSessionId: string, entry: PlanDecisionEntry): void {
  if (!agentSessionId || !entry.toolUseId) return
  tryRecords(sessionRecords(), 'plan-decision', (records) => records.append('plan-decision', agentSessionId, entry))
}

function isPlanDecision(value: unknown): value is PlanDecisionEntry {
  const { toolUseId, mode, resolution, at } = value as Partial<PlanDecisionEntry>
  if (typeof toolUseId !== 'string' || !toolUseId || typeof mode !== 'string' || typeof at !== 'number') return false
  return resolution === 'auto' || resolution === 'approved'
}

export function loadPlanDecisions(agentSessionId: string): Map<string, PlanDecisionEntry> {
  const kept = tryRecords(sessionRecords(), 'plan-decision', (records) => records.list('plan-decision', agentSessionId).records, [])
  return new Map(kept.filter(isPlanDecision).map((entry) => [entry.toolUseId, entry]))
}

export function discardPlanDecisions(agentSessionId: string): void {
  tryRecords(sessionRecords(), 'plan-decision', (records) => records.delete('plan-decision', agentSessionId))
}
