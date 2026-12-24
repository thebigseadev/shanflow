// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryItem, HistoryPage, SubAgentMeta, UsageSnapshot } from '@shared/protocol'
import { codexAgentSessionId, codexThreadId } from '@shared/codex'
import { logger } from '../platform/logger'
import type { ExternalSession, ForkFate, HistoryReadOpts, RewindFate, SettledEntry } from '../ports'
import type { GuidedThreads } from './adopted-threads'
import { classifyRpcError, codexNotInstalled, CodexUnavailableError, errorCode, type RpcErrorKind } from './errors'
import type { TurnWorkStore } from './m3-seams'
import { reopenFill } from './reopen-fill'
import { codexSessionsDir, watchRollouts } from './rollout-watch'
import { asyncSettled } from './async-questions'
import { answeredByTurn, historyFromTurns, type ReplayCtx } from './replay'
import type { Thread } from './server/protocol/v2/Thread'
import type { ThreadTurnsListResponse } from './server/protocol/v2/ThreadTurnsListResponse'
import type { Turn } from './server/protocol/v2/Turn'
import { REPLY_TOO_LARGE, RpcError, type RpcConnection } from './server/rpc'
import { spawnedChildren } from './subagent-cards'
import type { CodexThreadCatalog } from './thread-catalog'
import { CodexSubAgentHistory, type ChildReads, type SubAgentTree } from './subagent-history'
import { CodexThreadRewind } from './thread-rewind'

export interface CodexThreadsAccess {
  rpc(): Promise<RpcConnection>
  markUnloaded(threadId: string): void
  settle(threadId: string, timeoutMs: number): Promise<void>
  rootRead(turns: readonly Turn[]): void
  turnLive(threadId: string): boolean
}

type RootTurns = Pick<Thread, 'cwd' | 'turns'>

export interface CodexSidecars {
  interruptedPartials: (agentSessionId: string) => Record<string, string>
  answeredQuestions?: ((agentSessionId: string) => SettledEntry[]) | undefined
  guidedThreads?: Pick<GuidedThreads, 'delete'> | undefined
}

interface RootChildren {
  cwd: string
  children: string[]
}

export const MAX_HISTORY = 2000
const TURNS_PAGE = 50
const ROOT_CACHE = 16
const DELETE_SETTLE_MS = 3000
const READ_FALLBACK: ReadonlySet<RpcErrorKind> = new Set(['not-loaded', 'not-found'])
const NO_HISTORY: ReadonlySet<RpcErrorKind> = new Set(['no-rollout', 'not-found', 'not-loaded'])

type ThreadCall = (rpc: RpcConnection, threadId: string) => Promise<unknown>

const log = logger('codex/history')

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export class CodexTranscripts {
  private readonly roots = new Map<string, RootChildren>()
  private readonly trees = new Map<string, Promise<SubAgentTree>>()
  private readonly subAgents = new CodexSubAgentHistory((id) => this.access.turnLive(id))
  private readonly rewinds: CodexThreadRewind

  public constructor(
    private readonly access: CodexThreadsAccess,
    private readonly sidecars: CodexSidecars,
    private readonly turnWork?: TurnWorkStore | undefined,
    private readonly catalog?: CodexThreadCatalog | undefined
  ) {
    this.rewinds = new CodexThreadRewind(access, turnWork, sidecars.guidedThreads)
  }

  public async getHistory(agentSessionId: string, opts: HistoryReadOpts = {}): Promise<HistoryPage> {
    const threadId = codexThreadId(agentSessionId)
    try {
      const reader = new ThreadTurnsReader(await this.access.rpc())
      const partials = this.sidecars.interruptedPartials(agentSessionId)
      const root = await reader.root(threadId, partials, opts.all === true)
      this.remember(agentSessionId, root)
      const childOutcomes = await this.subAgents.outcomes(root.turns, reader)
      const work = this.turnWork && { ...this.turnWork.read(agentSessionId), ...this.turnWork.running?.(agentSessionId) }
      const records = this.sidecars.answeredQuestions?.(agentSessionId) ?? []
      const answered = answeredByTurn(records)
      const items = historyFromTurns(root.turns, {
        cwd: root.cwd,
        partials,
        childOutcomes,
        work,
        answered,
        asyncSettled: asyncSettled(records)
      })
      return opts.all ? { items } : capped(items)
    } catch (err) {
      if (!readsAsEmpty(err)) throw err
      log.warn(`history of ${threadId} reads as empty: ${errorText(err)}`)
      this.remember(agentSessionId, { cwd: '', turns: [] })
      return { items: [], missing: true }
    }
  }

  public async getSubAgentRuns(agentSessionId: string): Promise<Record<string, HistoryItem[]>> {
    return (await this.treeOf(agentSessionId)).runs
  }

  public async getSubAgentMeta(agentSessionId: string): Promise<Record<string, SubAgentMeta>> {
    return (await this.treeOf(agentSessionId)).meta
  }

  public async subAgentEffort(_agentSessionId: string, agentId: string): Promise<string | undefined> {
    try {
      const { thread } = await (await this.access.rpc()).request('thread/read', { threadId: agentId })
      return thread.reasoningEffort ?? undefined
    } catch (err) {
      log.debug(`effort of sub-agent ${agentId} unread: ${errorText(err)}`)
      return undefined
    }
  }

  public async discoverExternal(projectPath: string, opts: { mayStart: boolean }): Promise<ExternalSession[] | null> {
    try {
      return (await this.catalog?.list(projectPath, opts)) ?? null
    } catch (err) {
      if (!codexNotInstalled(err)) throw err
      log.debug(`thread list of ${projectPath} skipped: ${errorText(err)}`)
      return null
    }
  }

  public watchExternal(onSession: (agentSessionId: string, cwd: string) => void): () => void {
    return watchRollouts(codexSessionsDir(), (threadId, cwd) => onSession(codexAgentSessionId(threadId), cwd))
  }

  public latestUsage(agentSessionId: string): Promise<UsageSnapshot | null> {
    return reopenFill(() => this.access.rpc(), this.turnWork, agentSessionId)
  }

  public rename(agentSessionId: string, title: string): Promise<void> {
    return this.bestEffort('thread/name/set', agentSessionId, (rpc, threadId) =>
      rpc.request('thread/name/set', { threadId, name: title })
    )
  }

  public archive(agentSessionId: string): Promise<void> {
    return this.bestEffort('thread/archive', agentSessionId, async (rpc, threadId) => {
      await rpc.request('thread/archive', { threadId })
      this.access.markUnloaded(threadId)
    })
  }

  public unarchive(agentSessionId: string): Promise<void> {
    return this.bestEffort('thread/unarchive', agentSessionId, async (rpc, threadId) => {
      await rpc.request('thread/unarchive', { threadId })
      this.access.markUnloaded(threadId)
    })
  }

  public forkBefore(agentSessionId: string, anchor: string | undefined): Promise<ForkFate> { return this.rewinds.forkBefore(agentSessionId, anchor) }

  public rewindBefore(agentSessionId: string, anchor: string): Promise<RewindFate> { return this.rewinds.rewindBefore(agentSessionId, anchor) }

  public async delete(agentSessionId: string): Promise<boolean> {
    this.roots.delete(agentSessionId)
    this.turnWork?.delete(agentSessionId)
    const threadId = codexThreadId(agentSessionId)
    try {
      await this.access.settle(threadId, DELETE_SETTLE_MS)
      await (await this.access.rpc()).request('thread/delete', { threadId })
      this.access.markUnloaded(threadId)
      return true
    } catch (err) {
      log.warn(`thread/delete ${threadId} failed; the thread stays in the Codex home: ${errorText(err)}`)
      return false
    }
  }

  private treeOf(agentSessionId: string): Promise<SubAgentTree> {
    const inFlight = this.trees.get(agentSessionId)
    if (inFlight) return inFlight
    const tree = this.readTree(agentSessionId).finally(() => this.trees.delete(agentSessionId))
    this.trees.set(agentSessionId, tree)
    return tree
  }

  private async readTree(agentSessionId: string): Promise<SubAgentTree> {
    const reader = new ThreadTurnsReader(await this.access.rpc())
    let root = this.roots.get(agentSessionId)
    if (!root)
      root = this.remember(
        agentSessionId,
        await reader.root(codexThreadId(agentSessionId), this.sidecars.interruptedPartials(agentSessionId), false)
      )
    return this.subAgents.tree(root.children, reader, root.cwd)
  }

  private remember(agentSessionId: string, read: RootTurns): RootChildren {
    this.access.rootRead(read.turns)
    const root = { cwd: read.cwd, children: spawnedChildren(read.turns) }
    this.roots.delete(agentSessionId)
    this.roots.set(agentSessionId, root)
    const oldest = this.roots.size > ROOT_CACHE ? this.roots.keys().next().value : undefined
    if (oldest !== undefined) this.roots.delete(oldest)
    return root
  }

  private async bestEffort(method: string, agentSessionId: string, call: ThreadCall): Promise<void> {
    const threadId = codexThreadId(agentSessionId)
    try {
      await call(await this.access.rpc(), threadId)
    } catch (err) {
      if (!(err instanceof CodexUnavailableError) && !(err instanceof RpcError)) throw err
      log.warn(`${method} ${threadId} failed (${errorCode(err)})`, err.message)
    }
  }
}

class ThreadTurnsReader implements ChildReads {
  public constructor(private readonly rpc: RpcConnection) {}

  public async root(threadId: string, partials: Record<string, string>, full: boolean): Promise<RootTurns> {
    try {
      const { thread } = await this.rpc.request('thread/read', { threadId })
      return { cwd: thread.cwd, turns: await this.paged(threadId, full ? undefined : { cwd: thread.cwd, partials }) }
    } catch (err) {
      if (!READ_FALLBACK.has(classifyRpcError(err))) throw err
      log.info(`paged read of ${threadId} failed: ${errorText(err)}; reading the rollout instead`)
      const { thread } = await this.rpc.request('thread/read', { threadId, includeTurns: true })
      return { cwd: thread.cwd, turns: thread.turns }
    }
  }

  public async turns(threadId: string): Promise<Turn[]> {
    try {
      return await this.paged(threadId, undefined)
    } catch (err) {
      if (!READ_FALLBACK.has(classifyRpcError(err))) throw err
      return (await this.rpc.request('thread/read', { threadId, includeTurns: true })).thread.turns
    }
  }

  public async thread(threadId: string): Promise<Thread> {
    return (await this.rpc.request('thread/read', { threadId })).thread
  }

  public async lastTurn(threadId: string): Promise<Turn | undefined> {
    const page = await this.rpc.request('thread/turns/list', { threadId, itemsView: 'full', sortDirection: 'desc', limit: 1 })
    return page.data[0]
  }

  private async paged(threadId: string, cap: ReplayCtx | undefined): Promise<Turn[]> {
    const pages: Turn[][] = []
    let count = 0
    let cursor: string | null = null
    let limit = TURNS_PAGE
    do {
      const read = await this.page(threadId, cursor, limit)
      const page: ThreadTurnsListResponse = read.page
      limit = read.limit
      const turns = [...page.data].reverse()
      pages.push(turns)
      if (cap) count += historyFromTurns(turns, cap).length
      cursor = page.nextCursor
    } while (cursor !== null && (!cap || count <= MAX_HISTORY))
    return pages.reverse().flat()
  }

  private async page(threadId: string, cursor: string | null, limit: number): Promise<{ page: ThreadTurnsListResponse; limit: number }> {
    try {
      const params = { threadId, itemsView: 'full', sortDirection: 'desc', limit, ...(cursor !== null ? { cursor } : {}) } as const
      return { page: await this.rpc.request('thread/turns/list', params), limit }
    } catch (err) {
      if (limit === 1 || !(err instanceof RpcError) || err.code !== REPLY_TOO_LARGE) throw err
      return this.page(threadId, cursor, Math.max(1, Math.floor(limit / 10)))
    }
  }
}

function readsAsEmpty(err: unknown): boolean {
  if (err instanceof CodexUnavailableError) return false
  return NO_HISTORY.has(classifyRpcError(err))
}

function capped(items: HistoryItem[]): HistoryPage {
  const droppedItems = Math.max(0, items.length - MAX_HISTORY)
  return droppedItems ? { items: items.slice(droppedItems), droppedItems } : { items }
}
