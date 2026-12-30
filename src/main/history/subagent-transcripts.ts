// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryItem, SubAgentMeta } from '@shared/protocol'
import type { TranscriptFrame } from './transcript-frame'
import { parseHistory } from './parse-history'

interface MetaAcc {
  model?: string
  tokens: number
  first?: number
  last?: number
  ran?: number
}

interface SubAgentGroup {
  lines: string[]
  chars: number
  head: string
  acc: MetaAcc
}

export function parseSubAgentRuns(raw: string): Record<string, HistoryItem[]> {
  const parser = new SubAgentSidecarParser()
  parser.parse(raw)
  return parser.runs()
}

export function parseSubAgentMeta(raw: string): Record<string, SubAgentMeta> {
  return metaOf(scanSubAgentLines(raw))
}

export class SubAgentSidecarParser {
  private parsed = new Map<string, { key: string; items: HistoryItem[] }>()
  private groups = new Map<string, SubAgentGroup>()
  private seen = new Set<string>()
  private latest: Record<string, HistoryItem[]> | undefined

  public parse(raw: string): Record<string, SubAgentMeta> {
    this.groups = new Map()
    this.seen = new Set()
    return this.append(raw)
  }

  public append(raw: string): Record<string, SubAgentMeta> {
    scanInto(this.groups, this.seen, raw)
    this.latest = undefined
    return metaOf(this.groups)
  }

  public runs(): Record<string, HistoryItem[]> {
    if (this.latest) return this.latest
    const next = new Map<string, { key: string; items: HistoryItem[] }>()
    const runs: Record<string, HistoryItem[]> = {}
    for (const [pid, g] of this.groups) {
      const key = `${g.lines.length}:${g.chars}:${g.head}`
      const prev = this.parsed.get(pid)
      const items = prev?.key === key ? prev.items : parseHistory(g.lines.join('\n'))
      next.set(pid, { key, items })
      if (items.length) runs[pid] = items
    }
    this.parsed = next
    this.latest = runs
    return runs
  }
}

function scanSubAgentLines(raw: string): Map<string, SubAgentGroup> {
  const groups = new Map<string, SubAgentGroup>()
  scanInto(groups, new Set(), raw)
  return groups
}

function scanInto(groups: Map<string, SubAgentGroup>, seen: Set<string>, raw: string): void {
  for (const line of raw.split('\n')) {
    const obj = subAgentFrame(line, seen)
    if (!obj) continue
    const pid = obj.parent_tool_use_id as string
    let g = groups.get(pid)
    if (!g) {
      g = { lines: [], chars: 0, head: `${String(obj.uuid)}@${String(obj._capturedAt)}`, acc: { tokens: 0 } }
      groups.set(pid, g)
    }
    g.lines.push(line)
    g.chars += line.length
    tally(g.acc, obj)
  }
}

function subAgentFrame(line: string, seen: Set<string>): TranscriptFrame | undefined {
  if (!line.trim()) return undefined
  let obj: TranscriptFrame
  try {
    obj = JSON.parse(line)
  } catch {
    return undefined
  }
  const pid = obj?.parent_tool_use_id
  if (typeof pid !== 'string' || !pid) return undefined
  if (typeof obj.uuid === 'string') {
    if (seen.has(obj.uuid)) return undefined
    seen.add(obj.uuid)
  }
  return obj
}

function tally(a: MetaAcc, obj: TranscriptFrame): void {
  if (obj.subtype === 'agent_end' && typeof obj.duration_ms === 'number') a.ran = obj.duration_ms
  if (obj.type === 'assistant') {
    const m = obj.message
    if (typeof m?.model === 'string') a.model = m.model
    const out = m?.usage?.output_tokens
    if (typeof out === 'number') a.tokens += out
  }
  const t = obj._capturedAt
  if (typeof t === 'number') {
    a.first = a.first == null ? t : Math.min(a.first, t)
    a.last = a.last == null ? t : Math.max(a.last, t)
  }
}

function metaOf(groups: Map<string, SubAgentGroup>): Record<string, SubAgentMeta> {
  const out: Record<string, SubAgentMeta> = {}
  for (const [pid, { acc: a }] of groups) {
    const meta: SubAgentMeta = {}
    if (a.model) meta.model = a.model
    if (a.tokens) meta.tokens = a.tokens
    if (a.ran !== undefined) meta.durationMs = a.ran
    else if (a.first != null && a.last != null && a.last > a.first) {
      meta.durationMs = a.last - a.first
      meta.durationIsMessageSpan = true
    }
    out[pid] = meta
  }
  return out
}
