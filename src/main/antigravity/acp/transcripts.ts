// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { agyConversationId } from '@shared/antigravity'
import type { HistoryItem, HistoryPage, SubAgentMeta, UsageSnapshot } from '@shared/protocol'
import type { SettledEntry, ExternalSession, ExternalTranscripts, ForkFate, HistoryReadOpts, RewindFate } from '../../ports'
import type { HistoryCache } from '../history-cache'
import type { AgySubAgents } from '../local/sub-agents'
import { mediaCopier } from '../images'
import type { PromptLedgers } from '../ledger'
import { historyFromSteps } from '../replay'
import type { TurnRecords } from '../turn-records'
import { importedEntries, type AgyImports } from './agy-imports'
import { deleteConversations, type AcpHandoffs } from './handoff'
import type { AcpRecordStore } from './record'
import { subAgentMeta, subAgentRuns, subAgentsRanOn, type SubAgentRunsOf } from './subagent-items'
import type { StepFinal } from '../step-types'

const MAX_HISTORY = 2000

export interface AcpTranscriptDeps {
  cache: HistoryCache
  record: AcpRecordStore
  ledgers: PromptLedgers
  records: TurnRecords
  saveDir(): string
  answeredQuestions?: ((agentSessionId: string) => SettledEntry[]) | undefined
  running(cid: string): boolean
  handoffs?: (() => AcpHandoffs) | undefined
  imports?: AgyImports | undefined
  subAgents?: AgySubAgents | undefined
}

export class AcpTranscripts implements ExternalTranscripts {
  public readonly forkBefore?: (agentSessionId: string, anchor: string | undefined) => Promise<ForkFate>
  public readonly rewindBefore?: (agentSessionId: string, anchor: string) => Promise<RewindFate>

  public constructor(private readonly deps: AcpTranscriptDeps) {
    const handoffs = deps.handoffs
    if (!handoffs) return
    this.forkBefore = (id, anchor) => handoffs().forkBefore(id, anchor)
    this.rewindBefore = (id, anchor) => handoffs().rewindBefore(id, anchor)
  }

  public steps(cid: string): StepFinal[] {
    const cached = this.deps.cache.get(cid)
    if (cached) return cached
    const { steps } = this.deps.record.load(cid)
    this.deps.cache.seed(cid, steps)
    return steps
  }

  public discoverLocal(projectPath: string): ExternalSession[] {
    return this.deps.imports?.discover(projectPath) ?? []
  }

  public isWorkflowAgent(agentSessionId: string): boolean {
    return this.deps.imports?.isWorkflowAgent(agyConversationId(agentSessionId)) ?? false
  }

  public discoverExternal(projectPath: string): Promise<ExternalSession[] | null> {
    return Promise.resolve(this.discoverLocal(projectPath))
  }

  public watchExternal(onSession: (agentSessionId: string, cwd: string) => void): () => void {
    return this.deps.imports?.watch(onSession) ?? (() => {})
  }

  public async getHistory(agentSessionId: string, opts: HistoryReadOpts = {}): Promise<HistoryPage> {
    const items = this.items(agentSessionId)
    const droppedItems = opts.all ? 0 : Math.max(0, items.length - MAX_HISTORY)
    if (droppedItems) return { items: items.slice(droppedItems), droppedItems }
    return items.length || !this.gone(agyConversationId(agentSessionId)) ? { items } : { items, missing: 'gone' }
  }

  private gone(cid: string): boolean {
    const { imports, ledgers, record } = this.deps
    if (record.has(cid)) return false
    const ledger = ledgers.of(cid)
    if (ledger.entries().length) return true
    return !ledger.cwd() && !ledger.earlier().length && !!imports?.deletedInAgy(cid)
  }

  public items(agentSessionId: string): HistoryItem[] {
    const cid = agyConversationId(agentSessionId)
    const ledger = this.deps.ledgers.of(cid)
    const agyId = this.deps.imports?.pending(cid)
    const steps = agyId ? (this.deps.imports?.steps(cid, agyId) ?? []) : this.steps(cid)
    const entries = agyId ? importedEntries(steps) : ledger.entries().map((e) => (e.images?.length ? { ...e, images: ledger.imageUrls(e) } : e))
    return historyFromSteps(steps, {
      cwd: ledger.cwd() || (agyId ? (this.deps.imports?.folderOf(agyId) ?? '') : ''),
      entries,
      records: this.deps.records.read(cid),
      answered: this.deps.answeredQuestions?.(agentSessionId) ?? [],
      ...(this.deps.running(cid) ? { running: true as const } : {}),
      media: mediaCopier(this.deps.saveDir, () => cid)
    })
  }

  public workflowAgentHistory(agentSessionId: string, agentId: string): HistoryItem[] {
    const steps = this.deps.imports?.agentSteps(agentId) ?? []
    return historyFromSteps(steps, { cwd: this.deps.ledgers.of(agyConversationId(agentSessionId)).cwd(), entries: importedEntries(steps), records: [] })
  }

  public async getSubAgentRuns(agentSessionId: string): Promise<Record<string, HistoryItem[]>> {
    const { subAgents } = this.deps
    return subAgents ? subAgentRuns(subAgents, this.subAgentsOf(agentSessionId)) : {}
  }

  public async getSubAgentMeta(agentSessionId: string): Promise<Record<string, SubAgentMeta>> {
    const { subAgents } = this.deps
    return subAgents ? subAgentMeta(subAgents, this.subAgentsOf(agentSessionId)) : {}
  }

  public async subAgentEffort(agentSessionId: string, agentId: string): Promise<string | undefined> {
    const { subAgents } = this.deps
    return subAgents && subAgentsRanOn(subAgents, this.subAgentsOf(agentSessionId)).get(agentId)?.effort
  }

  private subAgentsOf(agentSessionId: string): SubAgentRunsOf {
    const { imports, ledgers, record } = this.deps
    const cid = agyConversationId(agentSessionId)
    const pending = imports?.pending(cid)
    const steps = pending ? (imports?.steps(cid, pending) ?? []) : this.steps(cid)
    const entries = pending ? importedEntries(steps) : ledgers.of(cid).entries()
    return { steps, entries, parentAgyId: pending ?? record.agyIdOf(cid), cwd: ledgers.of(cid).cwd(), running: this.deps.running(cid) }
  }

  public async latestUsage(agentSessionId: string): Promise<UsageSnapshot | null> {
    return this.deps.records.latestUsage(agyConversationId(agentSessionId))
  }

  public async rename(): Promise<void> {}

  public async archive(): Promise<void> {}

  public async unarchive(): Promise<void> {}

  public async delete(agentSessionId: string): Promise<boolean> {
    const cid = agyConversationId(agentSessionId)
    deleteConversations(this.deps, [cid, ...this.deps.ledgers.of(cid).earlier()])
    return true
  }
}
