// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { closeSync, openSync, readSync } from 'fs'
import { basename, dirname } from 'path'
import { createHash } from 'crypto'
import { classifyUserFrame, transcriptFrames, type TranscriptFrame } from '../transcript'
import type { ScanStore } from './transcript-scan-store'

export interface TranscriptInfo {
  aiTitle?: string | undefined
  customTitle?: string | undefined
  firstPrompt?: string | undefined
  rewoundFrom: string[]
  isSubAgent: boolean
  hasContent: boolean
}

export interface ScanTotals {
  convo: number
  sidechain: number
  aiTitle?: string
  customTitle?: string
  firstPrompt?: string
  rewoundFrom?: string[]
}

export interface ScanEntry {
  size: number
  mtimeMs: number
  offset: number
  fingerprint: string
  totals: ScanTotals
  pending?: ScanTotals
}

export type ReadRange = (fd: number, start: number, length: number) => Buffer

export const SCAN_FORMAT = 4

const MAX_ENTRIES = 4096
const EDGE_BYTES = 256
const NEWLINE = 0x0a
const MAX_LINEAGE = 64
const LINEAGE_MARK = '"derived-from"'

const readRangeSync: ReadRange = (fd, start, length) => {
  const buf = Buffer.allocUnsafe(length)
  return buf.subarray(0, readSync(fd, buf, 0, length, start))
}

function lineage(obj: TranscriptFrame): string[] {
  if (!Array.isArray(obj.sessions)) return []
  const own = typeof obj.sessionId === 'string' ? obj.sessionId : undefined
  return obj.sessions.flatMap((s: unknown) => {
    if (typeof s !== 'object' || s === null) return []
    const { id, via } = s as { id?: unknown; via?: unknown }
    return via === 'fork' && typeof id === 'string' && id !== own ? [id] : []
  })
}

function foldFrame(t: ScanTotals, obj: TranscriptFrame): void {
  if (obj.type === 'derived-from') {
    const ids = new Set([...(t.rewoundFrom ?? []), ...lineage(obj)])
    if (ids.size) t.rewoundFrom = [...ids].slice(0, MAX_LINEAGE)
    return
  }
  if (obj.type === 'ai-title' && typeof obj.aiTitle === 'string') {
    t.aiTitle = obj.aiTitle.trim()
    return
  }
  if (obj.type === 'custom-title' && typeof obj.customTitle === 'string') {
    t.customTitle = obj.customTitle.trim()
    return
  }
  if (obj.type === 'user' || obj.type === 'assistant') {
    t.convo++
    if (obj.isSidechain) t.sidechain++
  }
  if (obj.type === 'user' && !t.firstPrompt) {
    const c = classifyUserFrame(obj)
    if (c?.kind === 'prompt' && c.text) t.firstPrompt = c.text.replace(/\s+/g, ' ').trim().slice(0, 60)
  }
}

const settled = (t: ScanTotals): boolean => !!t.firstPrompt && t.convo > t.sidechain

function foldFrames(from: ScanTotals, bytes: Buffer): ScanTotals {
  const t = { ...from }
  for (let start = 0; start < bytes.length; ) {
    const nl = bytes.indexOf(NEWLINE, start)
    const end = nl < 0 ? bytes.length : nl
    const line = bytes.subarray(start, end)
    start = end + 1
    if (settled(t) && !line.includes('-title"') && !line.includes(LINEAGE_MARK)) continue
    for (const obj of transcriptFrames(line.toString('utf8'))) foldFrame(t, obj)
  }
  return t
}

function toInfo(t: ScanTotals): TranscriptInfo {
  return {
    aiTitle: t.aiTitle,
    customTitle: t.customTitle,
    firstPrompt: t.firstPrompt,
    rewoundFrom: t.rewoundFrom ?? [],
    hasContent: t.convo > 0,
    isSubAgent: t.convo > 0 && t.sidechain === t.convo
  }
}

export class TranscriptScanner {
  private readonly entries: Map<string, ScanEntry>

  public constructor(
    private readonly store?: ScanStore,
    private readonly readRange: ReadRange = readRangeSync
  ) {
    this.entries = store?.load() ?? new Map()
  }

  public info(file: string, stat: { size: number; mtimeMs: number }): TranscriptInfo {
    const prev = this.entries.get(file)
    if (prev && prev.size === stat.size && prev.mtimeMs === stat.mtimeMs) return toInfo(prev.pending ?? prev.totals)
    let fd: number | undefined
    try {
      fd = openSync(file, 'r')
      const entry = this.rescan(fd, stat, prev)
      this.remember(file, entry)
      return toInfo(entry.pending ?? entry.totals)
    } catch {
      return { rewoundFrom: [], isSubAgent: false, hasContent: false }
    } finally {
      if (fd !== undefined) closeSync(fd)
    }
  }

  public forget(file: string): void {
    if (this.entries.delete(file)) this.store?.changed(this.entries)
  }

  public retainOnly(dir: string, names: Set<string>): void {
    let dropped = false
    for (const file of this.entries.keys()) {
      if (dirname(file) !== dir || names.has(basename(file))) continue
      this.entries.delete(file)
      dropped = true
    }
    if (dropped) this.store?.changed(this.entries)
  }

  public flush(): void {
    this.store?.flush()
  }

  private rescan(fd: number, stat: { size: number; mtimeMs: number }, prev: ScanEntry | undefined): ScanEntry {
    const base = prev && stat.size > prev.size && this.fingerprint(fd, prev.offset) === prev.fingerprint ? prev : undefined
    const start = base?.offset ?? 0
    const bytes = this.readRange(fd, start, stat.size - start)
    const end = bytes.lastIndexOf(NEWLINE) + 1
    const totals = foldFrames(base?.totals ?? { convo: 0, sidechain: 0 }, bytes.subarray(0, end))
    const offset = start + end
    const entry: ScanEntry = { size: start + bytes.length, mtimeMs: stat.mtimeMs, offset, fingerprint: this.fingerprint(fd, offset), totals }
    if (end < bytes.length) entry.pending = foldFrames(totals, bytes.subarray(end))
    return entry
  }

  private fingerprint(fd: number, offset: number): string {
    const head = this.readRange(fd, 0, Math.min(EDGE_BYTES, offset))
    const tailStart = Math.max(0, offset - EDGE_BYTES)
    const tail = this.readRange(fd, tailStart, offset - tailStart)
    return createHash('sha1').update(head).update(tail).digest('hex')
  }

  private remember(file: string, entry: ScanEntry): void {
    this.entries.delete(file)
    this.entries.set(file, entry)
    for (const k of this.entries.keys()) {
      if (this.entries.size <= MAX_ENTRIES) break
      this.entries.delete(k)
    }
    this.store?.changed(this.entries)
  }
}
