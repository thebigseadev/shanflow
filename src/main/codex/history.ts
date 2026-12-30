// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryItem, HistoryPage, SubAgentMeta, UsageSnapshot } from '@shared/protocol'
import { codexAgentSessionId, codexThreadId } from '@shared/codex'
import { logger } from '../platform/logger'
import type { FolderTrusted, ExternalSession, ForkFate, HistoryReadOpts, RewindFate, SettledEntry } from '../ports'
import type { GuidedThreads } from './adopted-threads'
import { codexNotInstalled, CodexUnavailableError, ConversationUnknownError, errorCode, errorText } from './errors'
import { threadUnknown } from './gone-thread'
import type { TurnWorkStore } from './m3-seams'
import { reopenFill } from './reopen-fill'
import { codexSessionsDir, watchRollouts } from './rollout-watch'
import { asyncSettled } from './async-questions'
import { answeredByTurn, historyFromTurns } from './replay'
import type { Turn } from './server/protocol/v2/Turn'
import { RpcError, type RpcConnection } from './server/rpc'
import { spawnedChildren } from './subagent-cards'
import type { CodexThreadCatalog } from './thread-catalog'
import { CodexSubAgentHistory, type SubAgentTree } from './subagent-history'
import { CodexThreadRewind } from './thread-rewind'
import { MAX_HISTORY, ThreadTurnsReader, type RootTurns } from './thread-turns-reader'

export interface CodexThreadsAccess {
  rpc(): Promise<RpcConnection>
  markUnloaded(threadId: string): void
  quietCommands(threadId: string): void
  settle(threadId: string, timeoutMs: number): Promise<void>
  rootRead(turns: readonly Turn[]): void
  turnLive(threadId: string): boolean
}

export interface CodexSidecars {
  interruptedPartials: (agentSessionId: string) => Record<string, string>
  answeredQuestions?: ((agentSessionId: string) => SettledEntry[]) | undefined
  guidedThreads?: Pick<GuidedThreads, 'delete'> | undefined
  folderTrusted?: FolderTrusted | undefined
}

interface RootChildren {
  cwd: string
  children: string[]
}

const ROOT_CACHE = 16
const DELETE_SETTLE_MS = 3000

type ThreadCall = (rpc: RpcConnection, threadId: string) => Promise<unknown>

const log = logger('codex/history')

export class CodexTranscripts {
  private readonly roots = new Map<string, RootChildren>()
  private readonly shown = new Set<string>()
  private readonly trees = new Map<string, Promise<SubAgentTree>>()
  private readonly subAgents = new CodexSubAgentHistory((id) => this.access.turnLive(id))
  private readonly rewinds: CodexThreadRewind

  public constructor(
    private readonly access: CodexThreadsAccess,
    private readonly sidecars: CodexSidecars,
    private readonly turnWork?: TurnWorkStore | undefined,
    private readonly catalog?: CodexThreadCatalog | undefined
  ) {
    this.rewinds = new CodexThreadRewind(access, turnWork, sidecars.guidedThreads, sidecars.folderTrusted)
  }

  public hadMessages(threadId: string): boolean {
    return this.shown.has(threadId) || Object.keys(this.turnWork?.read(codexAgentSessionId(threadId)) ?? {}).length > 0
  }

  public async getHistory(agentSessionId: string, opts: HistoryReadOpts = {}): Promise<HistoryPage> {
    const threadId = codexThreadId(agentSessionId)
    try {
      const reader = new ThreadTurnsReader(await this.access.rpc())
      const partials = this.sidecars.interruptedPartials(agentSessionId)
      const root = await reader.root(threadId, partials, opts.all === true)
      this.remember(agentSessionId, root)
      if (root.turns.length) this.shown.add(threadId)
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
      return { items: [], missing: this.hadMessages(threadId) ? 'gone' : true }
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
      this.access.quietCommands(threadId)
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

function readsAsEmpty(err: unknown): boolean {
  return err instanceof ConversationUnknownError || threadUnknown(err)
}

function capped(items: HistoryItem[]): HistoryPage {
  const droppedItems = Math.max(0, items.length - MAX_HISTORY)
  return droppedItems ? { items: items.slice(droppedItems), droppedItems } : { items }
}
