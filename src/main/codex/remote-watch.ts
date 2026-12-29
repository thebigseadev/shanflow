// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../platform/logger'
import type { FolderTrusted } from '../ports'
import type { LoadedThreads } from './loaded-threads'
import { reopenConfig } from './project-trust'
import type { CodexServerHandle } from './server/supervisor'
import type { ThreadRouter } from './thread-router'

export interface RemoteWatchDeps {
  held(): boolean
  folderTrusted: FolderTrusted
  current(): CodexServerHandle | undefined
  loaded: Pick<LoadedThreads, 'has' | 'bare' | 'markBare' | 'unmark'>
  router: Pick<ThreadRouter, 'markOwn'>
  foreignTurn(threadId: string, turnId: string): boolean
  release(threadId: string): void
}

const log = logger('codex/remote')

export class RemoteWatch {
  private threadId: string | undefined

  public constructor(private readonly deps: RemoteWatchDeps) {}

  public watch(threadId: string): void {
    const previous = this.threadId
    this.threadId = threadId
    const generation = this.deps.current()?.generation
    if (previous !== undefined && previous !== threadId && generation !== undefined && this.deps.loaded.bare(previous, generation)) {
      this.deps.release(previous)
    }
    if (this.deps.held()) void this.subscribe(threadId)
  }

  public keeps(threadId: string): boolean {
    return this.deps.held() && threadId === this.threadId
  }

  public connected(): void {
    if (this.threadId !== undefined) void this.subscribe(this.threadId)
  }

  private async subscribe(threadId: string): Promise<void> {
    const handle = this.deps.current()
    if (!handle?.experimental) return
    const { generation, rpc } = handle
    const { loaded } = this.deps
    if (loaded.has(threadId, generation) || loaded.bare(threadId, generation)) return
    loaded.markBare(threadId, generation)
    try {
      const { thread } = await rpc.request('thread/resume', { threadId, excludeTurns: true, ...(await reopenConfig(rpc, threadId, this.deps.folderTrusted)) })
      this.deps.router.markOwn(threadId)
      if (thread.status.type !== 'active') return
      const page = await rpc.request('thread/turns/list', { threadId, itemsView: 'notLoaded', sortDirection: 'desc', limit: 1 })
      const last = page.data[0]
      if (last?.status === 'inProgress' && this.deps.current()?.generation === generation) this.deps.foreignTurn(threadId, last.id)
    } catch (err) {
      if (loaded.bare(threadId, generation)) loaded.unmark(threadId)
      log.info(`watching ${threadId} failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}
