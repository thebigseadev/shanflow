// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'fs'
import { appendLines } from '../platform/append-lines'

let dirReady = false
function dir(): string {
  const d = join(app.getPath('userData'), 'rewind-sidecar')
  if (!dirReady) {
    if (!existsSync(d)) mkdirSync(d, { recursive: true })
    dirReady = true
  }
  return d
}

const pathCache = new Map<string, string>()
function file(agentSessionId: string): string {
  const cached = pathCache.get(agentSessionId)
  if (cached) return cached
  const safe = agentSessionId.replace(/[^a-zA-Z0-9_-]/g, '-')
  const p = join(dir(), `${safe}.jsonl`)
  pathCache.set(agentSessionId, p)
  return p
}

const changes = new Map<string, number>()
const changed = (agentSessionId: string): void => void changes.set(agentSessionId, rewindVersion(agentSessionId) + 1)

export const rewindVersion = (agentSessionId: string): number => changes.get(agentSessionId) ?? 0

export function recordRewindRoot(agentSessionId: string, deadRoot: string): void {
  if (!agentSessionId || !deadRoot) return
  try {
    appendLines(file(agentSessionId), JSON.stringify({ deadRoot }) + '\n')
    changed(agentSessionId)
  } catch {
  }
}

export function loadRewindRoots(agentSessionId: string): string[] {
  let raw: string
  try {
    const f = file(agentSessionId)
    if (!existsSync(f)) return []
    raw = readFileSync(f, 'utf8')
  } catch {
    return []
  }
  const roots: string[] = []
  const seen = new Set<string>()
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try {
      const r = JSON.parse(line) as { deadRoot?: unknown }
      if (typeof r.deadRoot === 'string' && r.deadRoot && !seen.has(r.deadRoot)) {
        seen.add(r.deadRoot)
        roots.push(r.deadRoot)
      }
    } catch {
    }
  }
  return roots
}

export function discardRewindRoots(agentSessionId: string): void {
  try {
    const f = file(agentSessionId)
    if (!existsSync(f)) return
    rmSync(f)
    changed(agentSessionId)
  } catch {
  }
}
