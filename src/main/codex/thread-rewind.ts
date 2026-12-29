// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { codexAgentSessionId, codexThreadId } from '@shared/codex'
import { logger } from '../platform/logger'
import type { FolderTrusted, ForkFate, RewindFate } from '../ports'
import { folderKey, type GuidedThreads } from './adopted-threads'
import { classifyRpcError } from './errors'
import type { CodexThreadsAccess } from './history'
import type { TurnWorkStore } from './m3-seams'
import { reopenConfig } from './project-trust'
import type { ThreadTurnsListResponse } from './server/protocol/v2/ThreadTurnsListResponse'
import type { RpcConnection } from './server/rpc'

interface Cut {
  predecessor: string | undefined
  dropped: ReadonlySet<string>
}

const TURNS_PAGE = 50

const log = logger('codex/rewind')

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export class CodexThreadRewind {
  public constructor(
    private readonly access: CodexThreadsAccess,
    private readonly turnWork?: TurnWorkStore | undefined,
    private readonly guided?: Pick<GuidedThreads, 'delete'> | undefined,
    private readonly folderTrusted: FolderTrusted = () => false
  ) {}

  public async forkBefore(agentSessionId: string, anchor: string | undefined): Promise<ForkFate> {
    const rpc = await this.access.rpc()
    if (anchor === undefined) return this.fork(rpc, agentSessionId, undefined, new Set())
    const cut = await cutBefore(rpc, codexThreadId(agentSessionId), anchor)
    return cut.predecessor === undefined ? { kind: 'fresh' } : this.fork(rpc, agentSessionId, cut.predecessor, cut.dropped)
  }

  public async rewindBefore(agentSessionId: string, anchor: string): Promise<RewindFate> {
    const rpc = await this.access.rpc()
    const threadId = codexThreadId(agentSessionId)
    const cut = await cutBefore(rpc, threadId, anchor)
    this.access.quietCommands(threadId)
    if (cut.predecessor === undefined) return { kind: 'fresh' }
    try {
      await this.revert(rpc, threadId, anchor)
      return { kind: 'reverted' }
    } catch (err) {
      if (classifyRpcError(err) !== 'not-paginated') throw err
    }
    log.info(`thread ${threadId} keeps legacy history: rewinding by fork`)
    const fate = await this.fork(rpc, agentSessionId, cut.predecessor, cut.dropped)
    await this.archive(rpc, threadId)
    return fate
  }

  private async revert(rpc: RpcConnection, threadId: string, beforeTurnId: string): Promise<void> {
    try {
      await rpc.request('thread/revert', { threadId, beforeTurnId })
    } catch (err) {
      if (classifyRpcError(err) !== 'not-found') throw err
      await rpc.request('thread/resume', { threadId, excludeTurns: true, ...(await reopenConfig(rpc, threadId, this.folderTrusted)) })
      await rpc.request('thread/revert', { threadId, beforeTurnId })
      await release(rpc, threadId)
    }
    this.access.markUnloaded(threadId)
    this.guided?.delete(folderKey(threadId))
    const ranHere = this.turnWork?.read(codexAgentSessionId(threadId))[beforeTurnId] !== undefined
    if (!ranHere) this.guided?.delete(threadId)
  }

  private async fork(rpc: RpcConnection, agentSessionId: string, lastTurnId: string | undefined, dropped: ReadonlySet<string>): Promise<ForkFate> {
    const threadId = codexThreadId(agentSessionId)
    const { thread } = await rpc.request('thread/fork', { threadId, ...(lastTurnId ? { lastTurnId } : {}), excludeTurns: true, ...(await reopenConfig(rpc, threadId, this.folderTrusted)) })
    await release(rpc, thread.id)
    const forked = codexAgentSessionId(thread.id)
    const work = this.turnWork
    if (work) {
      for (const rec of Object.values(work.read(agentSessionId))) {
        if (!dropped.has(rec.codexTurnId)) work.record(forked, { ...rec, at: undefined, sessionId: undefined, spend: undefined })
      }
    }
    return { kind: 'forked', agentSessionId: forked }
  }

  private async archive(rpc: RpcConnection, threadId: string): Promise<void> {
    try {
      await rpc.request('thread/archive', { threadId })
      this.access.markUnloaded(threadId)
    } catch (err) {
      log.warn(`thread/archive ${threadId} after a rewind by fork failed: ${errorText(err)}`)
    }
  }
}

async function release(rpc: RpcConnection, threadId: string): Promise<void> {
  try {
    await rpc.request('thread/unsubscribe', { threadId })
  } catch (err) {
    log.warn(`thread/unsubscribe ${threadId} after a rewind failed: ${errorText(err)}`)
  }
}

async function cutBefore(rpc: RpcConnection, threadId: string, anchor: string): Promise<Cut> {
  const dropped = new Set<string>()
  let cursor: string | null = null
  do {
    const page: ThreadTurnsListResponse = await rpc.request('thread/turns/list', {
      threadId,
      itemsView: 'notLoaded',
      sortDirection: 'desc',
      limit: TURNS_PAGE,
      ...(cursor !== null ? { cursor } : {})
    })
    for (const turn of page.data) {
      if (dropped.has(anchor)) return { predecessor: turn.id, dropped }
      dropped.add(turn.id)
    }
    cursor = page.nextCursor
  } while (cursor !== null)
  if (!dropped.has(anchor)) throw new Error(`turn ${anchor} is not in Codex thread ${threadId}`)
  return { predecessor: undefined, dropped }
}
