// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { HistoryCandidate, HistoryEngine } from '@shared/protocol'
import { isWithinPath, pathKey, samePath } from '../platform/path-key'
import { isRolloutFile, rolloutFileCwd } from './codex-rollout-head'
import { claudeTranscriptCwd } from './claude-cwd'
import { antigravityHistory } from './antigravity-history'
import { logger } from '../platform/logger'

const log = logger('history-catalog')

export const MAX_CLAUDE_DIRS = 500
export const MAX_CLAUDE_DIRS_LISTED = 5000
export const MAX_ROLLOUTS = 5000
const CWD_TRIES_PER_DIR = 3
const READ_CONCURRENCY = 8

export interface CatalogOptions {
  claudeProjectsRoot: string
  codexSessionsRoot: string
  antigravityDataDirs?: readonly string[]
  isAdded(path: string): boolean
  dismissed: readonly string[]
  excludeWithin?: readonly string[]
  maxDirs?: number
  maxRollouts?: number
}

interface Tally {
  path: string
  engines: Set<HistoryEngine>
  sessionCount: number
  lastActiveAt: number
}

interface ClaudeDir {
  files: Array<{ full: string; mtimeMs: number }>
  newest: number
}

async function names(dir: string): Promise<string[]> {
  return readdir(dir).catch(() => [])
}

async function inBatches<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += READ_CONCURRENCY) out.push(...(await Promise.all(items.slice(i, i + READ_CONCURRENCY).map(fn))))
  return out
}

async function claudeDir(dir: string): Promise<ClaudeDir | undefined> {
  const transcripts = (await names(dir)).filter((f) => f.endsWith('.jsonl') && !f.startsWith('agent-'))
  const stats = await Promise.all(
    transcripts.map(async (f) => {
      const full = join(dir, f)
      const st = await stat(full).catch(() => undefined)
      return st?.isFile() && st.size > 0 ? { full, mtimeMs: st.mtimeMs } : undefined
    })
  )
  const files = stats.filter((x) => x !== undefined).sort((a, b) => b.mtimeMs - a.mtimeMs)
  return files.length ? { files, newest: files[0]!.mtimeMs } : undefined
}

async function dirCwd(dir: ClaudeDir): Promise<string | undefined> {
  for (const f of dir.files.slice(0, CWD_TRIES_PER_DIR)) {
    const cwd = await claudeTranscriptCwd(f.full)
    if (cwd !== undefined) return cwd
  }
  return undefined
}

export async function claudeDirCwd(dir: string): Promise<string | undefined> {
  const found = await claudeDir(dir)
  return found && dirCwd(found)
}

async function claudeHistory(root: string, maxDirs: number): Promise<Array<{ cwd: string; count: number; newest: number }>> {
  const dirNames = (await names(root)).slice(0, MAX_CLAUDE_DIRS_LISTED)
  const dirs = (await inBatches(dirNames, (d) => claudeDir(join(root, d)))).filter((d) => d !== undefined)
  const newestFirst = dirs.sort((a, b) => b.newest - a.newest).slice(0, maxDirs)
  const found = await inBatches(newestFirst, async (d) => {
    const cwd = await dirCwd(d)
    if (cwd === undefined) log.debug(`no cwd in ${basename(d.files[0]!.full)}`)
    return cwd === undefined ? undefined : { cwd, count: d.files.length, newest: d.newest }
  })
  return found.filter((x) => x !== undefined)
}

async function descending(dir: string): Promise<string[]> {
  return (await names(dir)).sort().reverse()
}

async function rolloutFiles(root: string, max: number): Promise<string[]> {
  const out: string[] = []
  for (const y of await descending(root))
    for (const m of await descending(join(root, y)))
      for (const d of await descending(join(root, y, m))) {
        for (const f of await descending(join(root, y, m, d))) {
          if (!isRolloutFile(f)) continue
          out.push(join(root, y, m, d, f))
          if (out.length >= max) return out
        }
      }
  return out
}

async function codexHistory(root: string, max: number): Promise<Array<{ cwd: string; mtimeMs: number }>> {
  const files = await rolloutFiles(root, max)
  const found = await inBatches(files, async (file) => {
    const [cwd, st] = await Promise.all([rolloutFileCwd(file).catch(() => undefined), stat(file).catch(() => undefined)])
    return cwd === undefined || !st ? undefined : { cwd, mtimeMs: st.mtimeMs }
  })
  return found.filter((x) => x !== undefined)
}

async function canonical(path: string): Promise<string> {
  return realpath(path).catch(() => path)
}

async function isFolder(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined))?.isDirectory() ?? false
}

export async function scanHistoryCatalog(opts: CatalogOptions): Promise<HistoryCandidate[]> {
  const [claude, codex] = await Promise.all([
    claudeHistory(opts.claudeProjectsRoot, opts.maxDirs ?? MAX_CLAUDE_DIRS),
    codexHistory(opts.codexSessionsRoot, opts.maxRollouts ?? MAX_ROLLOUTS)
  ])
  const tallies = new Map<string, Tally>()
  const tally = async (cwd: string, engine: HistoryEngine, count: number, at: number): Promise<void> => {
    const path = await canonical(cwd)
    const key = pathKey(path).replace(/(?<=.)[\\/]+$/, '')
    const t = tallies.get(key) ?? { path, engines: new Set<HistoryEngine>(), sessionCount: 0, lastActiveAt: 0 }
    t.engines.add(engine)
    t.sessionCount += count
    t.lastActiveAt = Math.max(t.lastActiveAt, at)
    tallies.set(key, t)
  }
  for (const c of claude) await tally(c.cwd, 'claude', c.count, c.newest)
  for (const c of codex) await tally(c.cwd, 'codex', 1, c.mtimeMs)
  for (const a of antigravityHistory(opts.antigravityDataDirs ?? [])) await tally(a.cwd, 'antigravity', a.count, a.newest)

  const excluded = opts.excludeWithin ?? []
  const kept = [...tallies.values()].filter(
    (t) => !opts.dismissed.some((d) => samePath(t.path, d)) && !excluded.some((root) => isWithinPath(t.path, root))
  )
  const candidates = await Promise.all(
    kept.map(async (t): Promise<HistoryCandidate> => ({
      path: t.path,
      name: basename(t.path) || t.path,
      engines: (['claude', 'codex', 'antigravity'] as const).filter((e) => t.engines.has(e)),
      sessionCount: t.sessionCount,
      lastActiveAt: t.lastActiveAt,
      exists: await isFolder(t.path),
      alreadyAdded: opts.isAdded(t.path)
    }))
  )
  return candidates.sort((a, b) => b.lastActiveAt - a.lastActiveAt)
}
