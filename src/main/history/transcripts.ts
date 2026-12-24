// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'os'
import { join, dirname } from 'path'
import {
  existsSync,
  readdirSync,
  statSync,
  mkdirSync,
  renameSync,
  unlinkSync,
  type Stats
} from 'fs'
import { projectTranscriptsDir, transcriptPath } from '../transcript'
import { discardPlanDecisions } from '../transcript/plan-decision-sidecar'
import { discardRewindRoots } from '../transcript/rewind-sidecar'
import { discardThinkingSidecar } from '../transcript/thinking-sidecar'
import { logger } from '../platform/logger'
import { TranscriptScanner } from './transcript-scan'
import { ScanStore } from './transcript-scan-store'
import { RenameLog } from './rename-log'
import type { DiscoveredSession } from '../ports/transcript-store'

export type { DiscoveredSession }

const tlog = logger('transcripts')

const projectDir = projectTranscriptsDir

export function moveTranscript(
  fromPath: string,
  toPath: string,
  agentSessionId: string
): boolean {
  const from = join(projectDir(fromPath), `${agentSessionId}.jsonl`)
  const to = join(projectDir(toPath), `${agentSessionId}.jsonl`)
  if (!existsSync(from) || existsSync(to)) return false
  mkdirSync(dirname(to), { recursive: true })
  renameSync(from, to)
  const kids = join(projectDir(fromPath), agentSessionId)
  const kidsTo = join(projectDir(toPath), agentSessionId)
  if (existsSync(kids) && !existsSync(kidsTo)) renameSync(kids, kidsTo)
  return true
}

export function transcriptExists(projectPath: string, agentSessionId: string): boolean {
  return existsSync(transcriptPath(projectPath, agentSessionId))
}

export function deleteTranscript(projectPath: string, agentSessionId: string): boolean {
  const file = transcriptPath(projectPath, agentSessionId)
  scanner.forget(file)
  try {
    const existed = existsSync(file)
    if (existed) unlinkSync(file)
    discardThinkingSidecar(agentSessionId)
    discardRewindRoots(agentSessionId)
    discardPlanDecisions(agentSessionId)
    return existed
  } catch (e) {
    tlog.warn(`deleteTranscript failed for ${agentSessionId.slice(0, 8)} (may linger in CLI picker): ${e instanceof Error ? e.message : e}`)
    return false
  }
}

const EMPTY_MIN_AGE_MS = 60_000

function transcriptNames(dir: string): string[] | undefined {
  try {
    return readdirSync(dir).filter((f) => f.endsWith('.jsonl'))
  } catch {
    return undefined
  }
}

function statNonEmpty(full: string, emptyCutoff: number): Stats | 'pruned' | undefined {
  try {
    const stat = statSync(full)
    if (!stat.isFile()) return undefined
    if (stat.size > 0) return stat
    if (stat.mtimeMs > emptyCutoff) return undefined
    unlinkSync(full)
    return 'pruned'
  } catch {
    return undefined
  }
}

const renameLog = new RenameLog()

const loadRenames = (): Map<string, string> => renameLog.renames(join(homedir(), '.claude', 'history.jsonl'))

let scanner = new TranscriptScanner()

export function persistTranscriptScans(file: string): void {
  scanner = new TranscriptScanner(new ScanStore(file))
}

export function flushTranscriptScans(): void {
  scanner.flush()
}

export function discoverSessions(projectPath: string): DiscoveredSession[] {
  const dir = projectDir(projectPath)
  const files = transcriptNames(dir)
  if (!files) return []

  const out: DiscoveredSession[] = []
  const renames = loadRenames()
  const emptyCutoff = Date.now() - EMPTY_MIN_AGE_MS
  scanner.retainOnly(dir, new Set(files))

  for (const f of files) {
    if (f.startsWith('agent-')) continue
    const full = join(dir, f)
    const stat = statNonEmpty(full, emptyCutoff)
    if (!stat || stat === 'pruned') continue

    const info = scanner.info(full, stat)
    const agentSessionId = f.replace(/\.jsonl$/, '')
    const rename = renames.get(agentSessionId)
    const title = info.customTitle || rename || info.aiTitle || info.firstPrompt
    if (info.isSubAgent || !info.hasContent || !title) continue

    out.push({
      agentSessionId,
      title,
      lastActiveAt: stat.mtimeMs,
      createdAt: stat.birthtimeMs || stat.mtimeMs,
      renamed: info.customTitle !== undefined || rename !== undefined
    })
  }
  return out.sort((a, b) => b.lastActiveAt - a.lastActiveAt)
}
