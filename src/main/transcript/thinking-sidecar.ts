// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { FrameContentBlock } from '../history/transcript-frame'
import { sessionRecords } from '../platform/kept-session-records'
import { tryRecords } from '../platform/try-records'
import type { SessionRecords } from '../ports'

const KIND = 'thinking-text'

export interface ThinkingRecord {
  messageId: string
  thinkingOrdinal: number
  text: string
  ms: number
}

export type ThinkingSidecar = Map<string, { text: string; ms: number }>

function keyOf(messageId: string, ordinal: number): string {
  return `${messageId}:${ordinal}`
}

export function recordThinking(sessionId: string, rec: ThinkingRecord): void {
  if (!sessionId || !rec.messageId || !rec.text.trim()) return
  tryRecords(sessionRecords(), KIND, (records) => records.append(KIND, sessionId, rec))
}

interface Loaded {
  last: number
  map: ThinkingSidecar
}

const MAX_LOADED = 4
const loaded = new Map<string, Loaded>()

function keepLoaded(sessionId: string, entry: Loaded): void {
  loaded.delete(sessionId)
  loaded.set(sessionId, entry)
  for (const oldest of loaded.keys()) {
    if (loaded.size <= MAX_LOADED) break
    loaded.delete(oldest)
  }
}

function addTo(map: ThinkingSidecar, rec: ThinkingRecord): void {
  if (typeof rec.messageId !== 'string' || typeof rec.thinkingOrdinal !== 'number' || typeof rec.text !== 'string') return
  const key = keyOf(rec.messageId, rec.thinkingOrdinal)
  const misnumbered = map.has(key)
  if (!misnumbered) map.set(key, { text: rec.text, ms: typeof rec.ms === 'number' ? rec.ms : 0 })
}

function readAdded(records: SessionRecords, sessionId: string): ThinkingSidecar {
  const entry = loaded.get(sessionId) ?? { last: 0, map: new Map() }
  const added = records.list(KIND, sessionId, entry.last)
  if (!added.last) return entry.map
  for (const rec of added.records) addTo(entry.map, rec as ThinkingRecord)
  entry.last = added.last
  keepLoaded(sessionId, entry)
  return entry.map
}

export function loadThinkingSidecar(sessionId: string): ThinkingSidecar {
  return tryRecords(sessionRecords(), KIND, (records) => readAdded(records, sessionId), new Map())
}

export function hydrateThinking(
  block: Pick<FrameContentBlock, 'thinking'>,
  sidecar: ThinkingSidecar,
  messageId: string,
  thinkingOrdinal: number
): { text: string; ms: number } {
  const repair = sidecar.get(keyOf(messageId, thinkingOrdinal))
  const sdk = block.thinking
  const text = typeof sdk === 'string' && sdk.trim() ? sdk : repair?.text ?? ''
  return { text, ms: repair?.ms ?? 0 }
}

export function discardThinkingSidecar(sessionId: string): void {
  loaded.delete(sessionId)
  tryRecords(sessionRecords(), KIND, (records) => records.delete(KIND, sessionId))
}
