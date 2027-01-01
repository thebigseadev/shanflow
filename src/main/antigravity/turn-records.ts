// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { agyAgentSessionId, agyWireModel } from '@shared/antigravity'
import type { AgentEngine, UsageCaps, UsageSnapshot } from '@shared/protocol'
import { logger } from '../platform/logger'
import { tryRecords } from '../platform/try-records'
import type { SessionRecords, TokenTurnRecord, UsageTurnSource } from '../ports'
import { isAgyVerifyReply } from './errors'
import type { AgyTurnRecord } from './turn-record'
import type { Usage } from './step-types'

const UNKNOWN_MODEL = 'unknown'
const log = logger('antigravity/turn-records')

export function spendOf(u: Usage | null | undefined): { tokens: number; spend: AgyTurnRecord['spend'] } {
  if (!u) return { tokens: 0, spend: { input: 0, cachedInput: 0, output: 0 } }
  return { tokens: u.total, spend: { input: u.prompt, cachedInput: u.cached, output: u.candidates + u.thoughts } }
}

function withAuthReason(record: AgyTurnRecord): AgyTurnRecord {
  const { failure } = record
  if (failure?.failure === 'auth' && !failure.authReason && isAgyVerifyReply(failure.message)) failure.authReason = 'verify'
  return record
}

export class TurnRecords implements UsageTurnSource {
  public readonly engine: AgentEngine = 'antigravity'
  public readonly caps: UsageCaps = { cacheReads: true, coldWrites: false, compactions: true, planCard: false }

  public constructor(private readonly records: SessionRecords) {}

  public append(cid: string, rec: AgyTurnRecord): void {
    try {
      this.records.append('agy-turn', cid, rec)
    } catch (err) {
      log.warn(`turn record of ${cid} not written: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  public read(cid: string): AgyTurnRecord[] {
    return (this.records.list('agy-turn', cid).records as AgyTurnRecord[]).map(withAuthReason)
  }

  public copy(from: string, to: string, anchors: ReadonlySet<string>): void {
    for (const r of this.read(from)) if (anchors.has(r.anchor)) this.records.append('agy-turn', to, r)
  }

  public spent(cid: string): number {
    return this.read(cid).reduce((sum, r) => sum + r.tokens, 0)
  }

  public latestUsage(cid: string): UsageSnapshot | null {
    const last = this.read(cid).findLast((r) => r.contextTokens !== undefined)
    if (last?.contextTokens === undefined) return null
    return { contextTokens: last.contextTokens, ...(last.contextWindow ? { contextWindow: last.contextWindow } : {}), tokens: this.spent(cid) }
  }

  public delete(cid: string): void {
    this.records.delete('agy-turn', cid)
  }

  public async turns(): Promise<TokenTurnRecord[]> {
    const seen = new Set<string>()
    const out: TokenTurnRecord[] = []
    for (const { key, record } of tryRecords(this.records, 'agy-turn', (records) => records.all('agy-turn'), [])) {
      const r = record as AgyTurnRecord
      if (seen.has(r.turnId)) continue
      seen.add(r.turnId)
      out.push({
        at: r.at,
        sessionId: r.sessionId,
        agentSessionId: agyAgentSessionId(key),
        ...r.spend,
        input: r.spend.input + r.spend.cachedInput,
        model: agyWireModel(r.model) ?? UNKNOWN_MODEL,
        serviceTier: r.serviceTier,
        ...(r.contextTokens ? { contextTokens: r.contextTokens } : {})
      })
    }
    return out
  }
}
