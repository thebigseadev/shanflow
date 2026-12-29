// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, dirname, join } from 'path'
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'fs/promises'
import type { ChangeType, FileChange } from '@shared/protocol'
import { DIFF, parseUnifiedDiff } from '../changes/diff-parse'
import type { ChangesWatchers } from '../changes/changes-watcher'
import { logger } from '../platform/logger'
import { leadsAway } from '../platform/other-computer'
import { runGit, runGitBytes } from '../vcs/git-run'

const hlog = logger('local-history')

const MAX_CAPTURE_BYTES = 1_048_576
const MAX_POINT_FILES = 1000
const CAPTURE_CONCURRENCY = 4
const STORM_QUIET_MS = 60_000

export interface LocalHistoryGit {
  dirtyPaths(cwd: string, untracked?: boolean): Promise<string[] | null>
  ignoredPaths(cwd: string, paths: string[]): Promise<Set<string>>
  diffPaths(cwd: string, from: string | null, to: string | null): Promise<string>
  indexContent(cwd: string, relPath: string): Promise<Buffer | null>
}

export interface LocalHistoryDeps {
  watchers: Pick<ChangesWatchers, 'acquire'>
  git: LocalHistoryGit
  shadowRoot: string
  turnActive(projectId: string): boolean
  onExternalPoint(projectId: string, files: FileChange[]): void
}

type PendingWork =
  | { kind: 'none' }
  | { kind: 'paths'; paths: Set<string> }
  | { kind: 'rescan' }

interface ProjectState {
  readonly projectId: string
  readonly cwd: string
  readonly release: () => void
  readonly seeded: Promise<void>
  readonly absent: Set<string>
  pending: PendingWork
  passRunning: boolean
  resyncHolds: number
  quietUntil: number
  quietTimer: ReturnType<typeof setTimeout> | null
}

export class LocalHistoryCapture {
  private readonly projects = new Map<string, ProjectState>()
  private seedChain: Promise<void> = Promise.resolve()

  public constructor(private readonly deps: LocalHistoryDeps) {}

  public start(projectId: string, cwd: string): void {
    if (this.projects.has(projectId)) return
    const absent = new Set<string>()
    const seeded = this.seedChain.then(() =>
      this.projects.get(projectId) === state ? this.seedBaseline(projectId, cwd, absent) : undefined
    )
    this.seedChain = seeded
    const state: ProjectState = {
      projectId,
      cwd,
      absent,
      seeded,
      release: this.deps.watchers.acquire(cwd, (paths) => this.enqueue(projectId, paths)),
      pending: { kind: 'none' },
      passRunning: false,
      resyncHolds: 0,
      quietUntil: 0,
      quietTimer: null
    }
    this.projects.set(projectId, state)
  }

  public stop(projectId: string): void {
    const state = this.projects.get(projectId)
    if (!state) return
    state.release()
    if (state.quietTimer) clearTimeout(state.quietTimer)
    this.projects.delete(projectId)
  }

  public stopAll(): void {
    for (const id of [...this.projects.keys()]) this.stop(id)
  }

  public async discard(projectId: string): Promise<void> {
    this.stop(projectId)
    await rm(join(this.deps.shadowRoot, projectId), { recursive: true, force: true })
  }

  public async resyncCheckpoint(projectId: string, relPaths: string[]): Promise<void> {
    const state = this.projects.get(projectId)
    if (!state) return
    state.resyncHolds++
    try {
      await state.seeded
      await this.resyncPaths(projectId, state.cwd, relPaths, state.absent)
    } finally {
      state.resyncHolds--
    }
    this.kick(projectId)
  }

  public noteTurnSettled(projectId: string): void {
    this.kick(projectId)
  }

  public async settle(projectId: string): Promise<void> {
    const state = this.projects.get(projectId)
    if (!state) return
    await state.seeded
    while (state.passRunning || (!this.paused(state) && state.pending.kind !== 'none')) {
      await new Promise((r) => setTimeout(r, 5))
    }
  }

  private enqueue(projectId: string, paths: ReadonlySet<string> | null): void {
    const state = this.projects.get(projectId)
    if (!state) return
    if (paths === null) {
      state.pending = { kind: 'rescan' }
    } else if (state.pending.kind === 'paths') {
      for (const p of paths) state.pending.paths.add(p)
      if (state.pending.paths.size > MAX_POINT_FILES) state.pending = { kind: 'rescan' }
    } else if (state.pending.kind === 'none') {
      state.pending = { kind: 'paths', paths: new Set(paths) }
    }
    this.kick(projectId)
  }

  private paused(state: ProjectState): boolean {
    return state.resyncHolds > 0 || Date.now() < state.quietUntil || this.deps.turnActive(state.projectId)
  }

  private kick(projectId: string): void {
    const state = this.projects.get(projectId)
    if (!state || state.passRunning || this.paused(state)) return
    if (state.pending.kind === 'none') return
    state.passRunning = true
    void this.drain(projectId, state)
  }

  private async drain(projectId: string, state: ProjectState): Promise<void> {
    try {
      await state.seeded
      while (this.projects.get(projectId) === state && !this.paused(state)) {
        const work = state.pending
        if (work.kind === 'none') break
        state.pending = { kind: 'none' }
        await this.capture(projectId, state, work)
      }
    } catch (e) {
      hlog.warn(`capture pass failed for ${projectId}: ${e instanceof Error ? e.message : e}`)
    } finally {
      state.passRunning = false
    }
  }

  private async capture(
    projectId: string,
    state: ProjectState,
    work: Exclude<PendingWork, { kind: 'none' }>
  ): Promise<void> {
    let candidates: string[]
    if (work.kind === 'rescan') {
      const dirty = await this.dirtyFew(state.cwd)
      if (dirty === null) return
      candidates = dirty
    } else {
      candidates = [...work.paths]
    }
    candidates = candidates.map((p) => p.replaceAll('\\', '/')).filter((p) => isCandidate(state.cwd, p))
    if (work.kind === 'paths' && candidates.length > 0) {
      const ignored = await this.deps.git.ignoredPaths(state.cwd, candidates)
      candidates = candidates.filter((p) => !ignored.has(p))
    }
    if (candidates.length > MAX_POINT_FILES) return this.quiet(projectId, state, candidates.length)
    if (candidates.length === 0) return
    candidates.sort()

    const rows: Array<FileChange | null> = new Array(candidates.length).fill(null)
    let next = 0
    const worker = async (): Promise<void> => {
      while (next < candidates.length) {
        const i = next++
        const rel = candidates[i]
        if (rel === undefined) continue
        rows[i] = await this.captureFile(state, rel).catch((e) => {
          hlog.debug(`capture skipped ${rel}: ${e instanceof Error ? e.message : e}`)
          return null
        })
      }
    }
    await Promise.all(Array.from({ length: Math.min(CAPTURE_CONCURRENCY, candidates.length) }, worker))

    const files = rows.filter((r): r is FileChange => r !== null)
    if (files.length > 0) this.deps.onExternalPoint(projectId, files)
  }

  private async quiet(projectId: string, state: ProjectState, paths: number): Promise<void> {
    hlog.warn(`storm for ${projectId}: ${paths} paths, not recorded; next look in ${STORM_QUIET_MS / 1000}s`)
    state.quietUntil = Date.now() + STORM_QUIET_MS
    state.absent.clear()
    await rm(this.shadowDir(projectId), { recursive: true, force: true })
    if (state.quietTimer) clearTimeout(state.quietTimer)
    state.quietTimer = setTimeout(() => {
      state.quietTimer = null
      state.quietUntil = 0
      if (this.projects.get(projectId) === state) this.kick(projectId)
    }, STORM_QUIET_MS)
    state.quietTimer.unref?.()
  }

  private async dirtyFew(cwd: string): Promise<string[] | null> {
    const all = await this.deps.git.dirtyPaths(cwd)
    return all && all.length > MAX_POINT_FILES ? this.deps.git.dirtyPaths(cwd, false) : all
  }

  private async captureFile(state: ProjectState, rel: string): Promise<FileChange | null> {
    const live = join(state.cwd, rel)
    const shadow = join(this.shadowDir(state.projectId), rel)
    const liveStat = await stat(live).catch(() => null)
    if (liveStat?.isDirectory()) return null
    if (!liveStat && state.absent.has(rel)) return null
    if (liveStat && liveStat.size > MAX_CAPTURE_BYTES) {
      await rm(shadow, { force: true })
      return null
    }
    const hasBaseline = await this.loadBaseline(state, rel, shadow)
    if (!liveStat) {
      if (!hasBaseline) return null
      const raw = await this.deps.git.diffPaths(state.cwd, shadow, null)
      await rm(shadow, { force: true })
      state.absent.add(rel)
      return row(rel, 'D', raw)
    }
    return this.captureLive(state, rel, { live, shadow, size: liveStat.size, hasBaseline })
  }

  private async captureLive(
    state: ProjectState,
    rel: string,
    at: { live: string; shadow: string; size: number; hasBaseline: boolean }
  ): Promise<FileChange | null> {
    const { live, shadow, hasBaseline } = at
    if (hasBaseline && (await sameBytes(shadow, live, at.size))) return null
    const raw = await this.deps.git.diffPaths(state.cwd, hasBaseline ? shadow : null, live)
    if (raw === '') return null
    await mkdir(dirname(shadow), { recursive: true })
    await copyFile(live, shadow)
    return row(rel, hasBaseline ? 'M' : 'N', raw)
  }

  private async loadBaseline(state: ProjectState, rel: string, shadow: string): Promise<boolean> {
    if (await isFile(shadow)) return true
    if (state.absent.delete(rel)) return false
    const blob = await this.deps.git.indexContent(state.cwd, rel)
    if (blob === null || blob.byteLength > MAX_CAPTURE_BYTES) return false
    await mkdir(dirname(shadow), { recursive: true })
    await writeFile(shadow, blob)
    return true
  }

  private async resyncPaths(projectId: string, cwd: string, rels: string[], absent: Set<string>): Promise<void> {
    for (const raw of rels) {
      const rel = raw.replaceAll('\\', '/')
      if (!isCandidate(cwd, rel)) continue
      const shadow = join(this.shadowDir(projectId), rel)
      try {
        const s = await stat(join(cwd, rel)).catch(() => null)
        if (s) absent.delete(rel)
        else absent.add(rel)
        if (!s || s.isDirectory() || s.size > MAX_CAPTURE_BYTES) {
          await rm(shadow, { force: true })
        } else {
          await mkdir(dirname(shadow), { recursive: true })
          await copyFile(join(cwd, rel), shadow)
        }
      } catch (e) {
        hlog.debug(`resync skipped ${rel}: ${e instanceof Error ? e.message : e}`)
      }
    }
  }

  private async seedBaseline(projectId: string, cwd: string, absent: Set<string>): Promise<void> {
    try {
      await rm(join(this.deps.shadowRoot, projectId), { recursive: true, force: true })
      const dirty = await this.dirtyFew(cwd)
      if (dirty && dirty.length > MAX_POINT_FILES) hlog.warn(`baseline for ${projectId}: ${dirty.length} dirty paths, not copied`)
      else if (dirty) await this.resyncPaths(projectId, cwd, dirty, absent)
    } catch (e) {
      hlog.warn(`baseline seed failed for ${projectId}: ${e instanceof Error ? e.message : e}`)
    }
  }

  private shadowDir(projectId: string): string {
    return join(this.deps.shadowRoot, projectId, 'shadow')
  }
}

function isCandidate(cwd: string, rel: string): boolean {
  if (rel.length === 0) return false
  if (rel === '.git' || rel.startsWith('.git/')) return false
  if (rel === '.DS_Store' || rel.endsWith('/.DS_Store')) return false
  if (rel.startsWith('/') || /^[A-Za-z]:/.test(rel)) return false
  return !rel.split('/').includes('..') && !leadsAway(join(cwd, rel), cwd)
}

function row(rel: string, changeType: ChangeType, raw: string): FileChange {
  const parsed = parseUnifiedDiff(raw)
  const dir = dirname(rel)
  return {
    path: rel,
    fileName: basename(rel),
    dir: dir === '.' ? '' : dir + '/',
    changeType,
    additions: parsed.additions,
    deletions: parsed.deletions,
    hunks: parsed.hunks
  }
}

async function sameBytes(shadow: string, live: string, liveSize: number): Promise<boolean> {
  if ((await stat(shadow)).size !== liveSize) return false
  const [a, b] = await Promise.all([readFile(shadow), readFile(live)])
  return a.equals(b)
}

async function isFile(path: string): Promise<boolean> {
  const s = await stat(path).catch(() => null)
  return s !== null && s.isFile()
}

function stdoutOf(e: unknown): string {
  const out = (e as { stdout?: unknown }).stdout
  return typeof out === 'string' ? out : ''
}

export function defaultLocalHistoryGit(): LocalHistoryGit {
  return {
    async dirtyPaths(cwd, untracked = true) {
      const out = await runGit(cwd, ['status', '--porcelain=v1', '--no-renames', untracked ? '-uall' : '-uno', '-z']).catch(() => null)
      if (out === null) return null
      return out
        .split('\0')
        .filter((l) => l.length > 3)
        .map((l) => l.slice(3))
    },

    async ignoredPaths(cwd, paths) {
      if (paths.length === 0) return new Set()
      const out = await runGit(cwd, ['check-ignore', '--stdin', '-z'], { input: paths.join('\0') }).catch(stdoutOf)
      return new Set(out.split('\0').filter(Boolean))
    },

    diffPaths: (cwd, from, to) => runGit(cwd, [...DIFF, '--no-index', '--', from ?? '/dev/null', to ?? '/dev/null']).catch(stdoutOf),

    indexContent: (cwd, relPath) => runGitBytes(cwd, ['show', `:0:${relPath}`]).catch(() => null)
  }
}
