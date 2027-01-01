// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { AGY_ACP_ID_PREFIX, agyAgentSessionId, agyConversationId } from '@shared/antigravity'
import type { HistoryItem } from '@shared/protocol'
import type { CarriedConversation, ForkFate, RewindFate } from '../../ports'
import { cutBeforePrompt, type CarryText } from '../../transcript'
import type { HistoryCache } from '../history-cache'
import { ordinalOf } from '../item-ids'
import { newConversationId } from '../conversation'
import type { AcpStep } from './acp-step'
import { copyConversation, cutOf, type CopyDeps, type SourceConversation } from './handoff-copy'
import { renderHandoff } from './handoff-frame'

export interface HandoffDeps extends CopyDeps {
  cache: HistoryCache
  history(agentSessionId: string): Promise<HistoryItem[]>
  imported?: ((cid: string) => SourceConversation | undefined) | undefined
}

interface Retired {
  old: string
  next: string
}

const newCid = (): string => `${AGY_ACP_ID_PREFIX}${newConversationId()}`

export function deleteConversations(deps: Pick<HandoffDeps, 'cache' | 'ledgers' | 'records' | 'record'>, cids: readonly string[]): void {
  deps.record.together(() => {
    for (const cid of cids) for (const kept of [deps.ledgers, deps.records, deps.record]) kept.delete(cid)
  })
  for (const cid of cids) {
    deps.cache.forget(cid)
    deps.ledgers.deleteMedia(cid)
  }
}

export class AcpHandoffs {
  private readonly retired = new Map<string, Retired>()

  public constructor(private readonly deps: HandoffDeps) {}

  public async forkBefore(agentSessionId: string, anchor: string | undefined): Promise<ForkFate> {
    const cid = agyConversationId(agentSessionId)
    const source = this.sourceOf(cid)
    const k = anchor === undefined ? undefined : ordinalOf(source.entries, anchor)
    const next = await this.seed(cid, source, k === undefined ? undefined : anchor, k)
    return next ? { kind: 'forked', agentSessionId: agyAgentSessionId(next) } : { kind: 'fresh' }
  }

  public async rewindBefore(agentSessionId: string, anchor: string): Promise<RewindFate> {
    const cid = agyConversationId(agentSessionId)
    const source = this.sourceOf(cid)
    const k = ordinalOf(source.entries, anchor)
    if (k === undefined) throw new Error('That message isn’t in this thread any more.')
    const next = k === 0 ? undefined : await this.seed(cid, source, anchor, k)
    if (!next) return { kind: 'fresh' }
    this.deps.ledgers.of(next).addEarlier(cid)
    this.retired.set(next, { old: cid, next })
    return { kind: 'forked', agentSessionId: agyAgentSessionId(next) }
  }

  public turnStarting(cid: string): void {
    const won = this.retired.get(cid) ?? [...this.retired.values()].find((r) => r.old === cid)
    if (!won) return
    this.retired.delete(won.next)
    const loser = won.next === cid ? won.old : won.next
    deleteConversations(this.deps, [loser])
    if (loser === won.old) this.deps.ledgers.of(won.next).dropEarlier(won.old)
  }

  public seedCarry(frame: CarryText, cwd: string): CarriedConversation {
    const cid = newCid()
    const step: AcpStep = { id: `${cid}:0`, trajectoryId: cid, parentTrajectoryId: '', index: 0, type: 'TEXT_RESPONSE', source: 'USER', target: 'UNKNOWN', status: 'DONE', text: frame.text }
    this.deps.record.together(() => {
      this.deps.ledgers.create(cid, { entries: [{ anchor: randomUUID(), kind: 'carry', turnId: 'carry' }], cwd })
      this.deps.record.seed(cid, [step], { acpSessionId: '', cwd, dirs: [], pendingCarry: frame.text, nextIndex: 1 })
    })
    return { agentSessionId: agyAgentSessionId(cid), turns: frame.turns, summary: false, omitted: frame.omitted }
  }

  private async seed(cid: string, source: SourceConversation, anchor: string | undefined, k: number | undefined): Promise<string | undefined> {
    const { deps } = this
    const cut = cutOf(source.conv, source.entries, k)
    if (!cut.steps.length) return undefined
    const next = newCid()
    copyConversation(deps, { from: cid, next }, cut, await this.frameOf(cid, anchor))
    return next
  }

  private sourceOf(cid: string): SourceConversation {
    const { imported, record, ledgers } = this.deps
    return imported?.(cid) ?? { conv: record.load(cid), entries: ledgers.of(cid).entries() }
  }

  public async frameOf(cid: string, anchor: string | undefined): Promise<string | undefined> {
    const items = await this.deps.history(agyAgentSessionId(cid))
    const window = this.deps.records.latestUsage(cid)?.contextWindow
    return renderHandoff(anchor === undefined ? items : cutBeforePrompt(items, anchor), window)?.text
  }
}
