// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { watch as fsWatch, type FSWatcher } from 'fs'
import { logger } from '../platform/logger'

const wlog = logger('changes-watcher')

const DEBOUNCE_MS = 300

const MAX_PENDING_PATHS = 500

export interface TreeWatchHandle {
  close(): void
}
export type TreeWatcher = (dir: string, onChange: (relPath: string | null) => void) => TreeWatchHandle

export type DirtyListener = (paths: ReadonlySet<string> | null) => void

interface Entry {
  handle: TreeWatchHandle
  timer: ReturnType<typeof setTimeout> | null
  listeners: Set<DirtyListener>
  pending: Set<string> | null
}

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'out',
  'build',
  'release',
  '.next',
  '.cache',
  'coverage',
  'target',
  '.vite',
  '.turbo',
  '.parcel-cache',
  'test-results',
  'playwright-report'
])

const APP_WORKTREES = '.claude/worktrees/'

function isRelevant(relPath: string | null): boolean {
  if (relPath === null) return true
  const path = relPath.replaceAll('\\', '/')
  if (path.startsWith(APP_WORKTREES)) return false
  if (path !== '.git' && !path.startsWith('.git/')) {
    return !path.split('/').some((segment) => SKIP_DIRS.has(segment))
  }
  return path === '.git/HEAD' || path === '.git/packed-refs' || path.startsWith('.git/refs/')
}

export class ChangesWatchers {
  private readonly entries = new Map<string, Entry>()

  public constructor(private readonly watchTree: TreeWatcher = defaultTreeWatcher) {}

  public acquire(cwd: string, onDirty: DirtyListener): () => void {
    let entry = this.entries.get(cwd)
    if (!entry) {
      const created: Entry = {
        handle: { close: () => {} },
        timer: null,
        listeners: new Set(),
        pending: new Set()
      }
      created.handle = this.watchTree(cwd, (relPath) => {
        if (!isRelevant(relPath)) return
        this.note(created, relPath)
        this.schedule(cwd)
      })
      this.entries.set(cwd, created)
      entry = created
    }
    entry.listeners.add(onDirty)
    let released = false
    return () => {
      if (released) return
      released = true
      this.detach(cwd, onDirty)
    }
  }

  public closeAll(): void {
    for (const entry of this.entries.values()) {
      if (entry.timer) clearTimeout(entry.timer)
      entry.handle.close()
    }
    this.entries.clear()
  }

  private detach(cwd: string, onDirty: DirtyListener): void {
    const entry = this.entries.get(cwd)
    if (!entry) return
    entry.listeners.delete(onDirty)
    if (entry.listeners.size > 0) return
    if (entry.timer) clearTimeout(entry.timer)
    entry.handle.close()
    this.entries.delete(cwd)
  }

  private note(entry: Entry, relPath: string | null): void {
    if (relPath === null) {
      entry.pending = null
      return
    }
    if (entry.pending === null) return
    entry.pending.add(relPath.replaceAll('\\', '/'))
    if (entry.pending.size > MAX_PENDING_PATHS) entry.pending = null
  }

  private schedule(cwd: string): void {
    const entry = this.entries.get(cwd)
    if (!entry) return
    if (entry.timer) clearTimeout(entry.timer)
    entry.timer = setTimeout(() => {
      entry.timer = null
      const paths = entry.pending
      entry.pending = new Set()
      for (const listener of entry.listeners) listener(paths)
    }, DEBOUNCE_MS)
  }
}

function defaultTreeWatcher(dir: string, onChange: (relPath: string | null) => void): TreeWatchHandle {
  let watcher: FSWatcher
  try {
    watcher = fsWatch(dir, { persistent: false, recursive: true }, (_event, filename) =>
      onChange(filename === null ? null : filename.toString())
    )
  } catch (e) {
    wlog.warn(`tree watch unavailable for ${dir}: ${e instanceof Error ? e.message : e}`)
    return { close: () => {} }
  }
  watcher.on('error', () => {})
  return { close: () => watcher.close() }
}
