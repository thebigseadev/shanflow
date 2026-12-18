// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { z } from 'zod'
import {
  HISTORY_SYNC_MAX_PATHS,
  type AgentEvent,
  type HistoryCandidate,
  type HistorySyncCheck,
  type HistorySyncMode,
  type HistorySyncResult,
  type Project
} from '@shared/protocol'
import type { HistorySyncStatePort } from '../ports/history-sync-state'
import { samePath } from '../platform/path-key'
import { logger } from '../platform/logger'

const log = logger('history-sync')

const ApplyInput = z.object({
  paths: z
    .array(z.string().min(1).max(4096).refine(isAbsolute, 'path must be absolute'))
    .max(HISTORY_SYNC_MAX_PATHS),
  mode: z.enum(['auto', 'off']),
  skipped: z
    .array(z.string().min(1).max(4096).refine(isAbsolute, 'path must be absolute'))
    .max(HISTORY_SYNC_MAX_PATHS)
    .default([])
})

const ModeInput = z.enum(['unset', 'auto', 'off'])

export interface HistoryScanFilter {
  isAdded(path: string): boolean
  dismissed: readonly string[]
}

export interface HistorySyncDeps {
  state: HistorySyncStatePort
  projects: { listProjects(): Project[] }
  scan(filter: HistoryScanFilter): Promise<HistoryCandidate[]>
  add(path: string): Project
  emit(event: AgentEvent): void
}

async function isFolder(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined))?.isDirectory() ?? false
}

export class HistorySync {
  private chain: Promise<unknown> = Promise.resolve()

  public constructor(private readonly deps: HistorySyncDeps) {}

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn)
    this.chain = run.catch(() => undefined)
    return run
  }

  public idle(): Promise<void> {
    return this.chain.then(() => undefined)
  }

  private isAdded = (path: string): boolean => this.deps.projects.listProjects().some((p) => samePath(p.path, path))

  private isDismissed(path: string): boolean {
    return this.deps.state.dismissed().some((d) => samePath(d, path))
  }

  public mode(): HistorySyncMode {
    return this.deps.state.mode()
  }

  public setMode(mode: HistorySyncMode): void {
    this.deps.state.setMode(ModeInput.parse(mode))
  }

  public scan(): Promise<HistoryCandidate[]> {
    return this.deps.scan({ isAdded: this.isAdded, dismissed: [] })
  }

  public check(): Promise<HistorySyncCheck> {
    return this.serial(async (): Promise<HistorySyncCheck> => {
      const mode = this.deps.state.mode()
      if (mode === 'off') return { mode }
      const found = await this.deps.scan({ isAdded: this.isAdded, dismissed: this.deps.state.dismissed() })
      const fresh = found.filter((c) => !c.alreadyAdded)
      if (mode === 'unset') return { mode, candidates: fresh }
      return { mode, added: await this.addAll(fresh.filter((c) => c.exists).map((c) => c.path)) }
    })
  }

  public async apply(paths: string[], mode: 'auto' | 'off', skipped: string[] = []): Promise<HistorySyncResult> {
    const input = ApplyInput.parse({ paths, mode, skipped })
    return this.serial(async () => {
      this.deps.state.setMode(input.mode)
      for (const p of input.skipped) this.deps.state.dismiss(p)
      for (const p of input.paths) this.deps.state.undismiss(p)
      return { added: await this.addAll(input.paths) }
    })
  }

  public projectRemoved(path: string): void {
    this.deps.state.dismiss(path)
  }

  public noticeFolder(cwd: string): void {
    if (this.deps.state.mode() !== 'auto') return
    void this.serial(async () => {
      if (this.deps.state.mode() !== 'auto' || this.isDismissed(cwd) || this.isAdded(cwd)) return
      await this.addAll([cwd])
    })
  }

  private async addAll(paths: readonly string[]): Promise<number> {
    const ids: string[] = []
    for (const path of paths) {
      if (this.isAdded(path) || !(await isFolder(path))) continue
      try {
        ids.push(this.deps.add(path).id)
      } catch (e) {
        log.warn(`could not add ${path}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    if (ids.length) this.deps.emit({ type: 'projects.synced', projectIds: ids })
    return ids.length
  }
}
