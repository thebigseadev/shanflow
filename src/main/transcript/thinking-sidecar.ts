// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from 'electron'
import { join } from 'path'
import { closeSync, existsSync, mkdirSync, openSync, readSync, rmSync, statSync } from 'fs'
import { appendFile, rm } from 'fs/promises'
import type { FrameContentBlock } from '../history/transcript-frame'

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

let dirReady = false
function dir(): string {
  const d = join(app.getPath('userData'), 'thinking-sidecar')
  if (!dirReady) {
    if (!existsSync(d)) mkdirSync(d, { recursive: true })
    dirReady = true
  }
  return d
}

const pathCache = new Map<string, string>()
function file(sessionId: string): string {
  const cached = pathCache.get(sessionId)
  if (cached) return cached
  const safe = sessionId.replace(/[^a-zA-Z0-9_-]/g, '-')
  const p = join(dir(), `${safe}.jsonl`)
  pathCache.set(sessionId, p)
  return p
}

const writeChains = new Map<string, Promise<void>>()

export function recordThinking(sessionId: string, rec: ThinkingRecord): void {
  if (!sessionId || !rec.messageId || !rec.text.trim()) return
  try {
    const line = JSON.stringify(rec) + '\n'
    const f = file(sessionId)
    const next = (writeChains.get(f) ?? Promise.resolve())
      .catch(() => {})
      .then(() => appendFile(f, line, 'utf8'))
      .catch(() => {})
    writeChains.set(f, next)
  } catch {
  }
}

const MAX_LOADED = 4
const loaded = new Map<string, { size: number; map: ThinkingSidecar }>()

export function loadThinkingSidecar(sessionId: string): ThinkingSidecar {
  try {
    const f = file(sessionId)
    const st = statSync(f, { throwIfNoEntry: false })
    if (!st) return new Map()
    let entry = loaded.get(sessionId)
    loaded.delete(sessionId)
    if (!entry || st.size < entry.size) entry = { size: 0, map: new Map() }
    if (st.size > entry.size) entry.size += parseInto(entry.map, readFrom(f, entry.size, st.size))
    loaded.set(sessionId, entry)
    for (const k of loaded.keys()) {
      if (loaded.size <= MAX_LOADED) break
      loaded.delete(k)
    }
    return entry.map
  } catch {
    return new Map()
  }
}

function readFrom(f: string, from: number, to: number): Buffer {
  const buf = Buffer.allocUnsafe(to - from)
  const fd = openSync(f, 'r')
  try {
    return buf.subarray(0, readSync(fd, buf, 0, buf.length, from))
  } finally {
    closeSync(fd)
  }
}

function parseInto(map: ThinkingSidecar, chunk: Buffer): number {
  const end = chunk.lastIndexOf(0x0a) + 1
  for (const line of chunk.toString('utf8', 0, end).split('\n')) {
    if (!line.trim()) continue
    try {
      const r = JSON.parse(line) as ThinkingRecord
      if (typeof r.messageId !== 'string' || typeof r.thinkingOrdinal !== 'number' || typeof r.text !== 'string') continue
      const key = keyOf(r.messageId, r.thinkingOrdinal)
      const misnumbered = map.has(key)
      if (!misnumbered) map.set(key, { text: r.text, ms: typeof r.ms === 'number' ? r.ms : 0 })
    } catch {
    }
  }
  return end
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
  try {
    const f = file(sessionId)
    rmSync(f, { force: true })
    const writing = writeChains.get(f)
    if (writing) writeChains.set(f, writing.then(() => rm(f, { force: true })).catch(() => {}))
  } catch {
  }
}
