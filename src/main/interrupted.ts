// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionRecords } from './platform/kept-session-records'
import { tryRecords } from './platform/try-records'

interface InterruptedPartial {
  id: string
  text: string
}

export function recordInterruptedPartial(agentSessionId: string, id: string, text: string): void {
  if (!agentSessionId || !id || !text.trim()) return
  const partial: InterruptedPartial = { id, text }
  tryRecords(sessionRecords(), 'partial', (records) => records.append('partial', agentSessionId, partial))
}

const isPartial = (value: unknown): value is InterruptedPartial => {
  const partial = value as Partial<InterruptedPartial>
  return typeof partial.id === 'string' && typeof partial.text === 'string'
}

export function getInterruptedPartials(agentSessionId: string): Record<string, string> {
  const kept = tryRecords(sessionRecords(), 'partial', (records) => records.list('partial', agentSessionId).records, [])
  return Object.fromEntries(kept.filter(isPartial).map(({ id, text }) => [id, text]))
}

export function copyInterruptedPartials(fromAgentSessionId: string, toAgentSessionId: string): void {
  tryRecords(sessionRecords(), 'partial', (records) => records.copy('partial', fromAgentSessionId, toAgentSessionId))
}

export function deleteInterruptedPartials(agentSessionId: string): void {
  tryRecords(sessionRecords(), 'partial', (records) => records.delete('partial', agentSessionId))
}
