// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, PlanStep, UsageCaps } from '@shared/protocol'
import type { TurnSpend, TurnWorkRecord } from './codex-adapter'
import type { SessionRecords, TokenTurnRecord, UsageTurnSource } from './ports'
import { sessionRecords } from './platform/kept-session-records'
import { tryRecords } from './platform/try-records'

export type TurnWorkLine = TurnWorkRecord

export class CodexTurnWorkStore implements UsageTurnSource {
  public readonly engine: AgentEngine = 'codex'
  public readonly caps: UsageCaps = { cacheReads: true, coldWrites: false, compactions: false, planCard: false }
  private readonly runs = new Map<string, TurnWorkLine>()

  public constructor(private readonly records: () => SessionRecords) {}

  public async turns(): Promise<TokenTurnRecord[]> {
    const turns = new Map<string, TokenTurnRecord | undefined>()
    for (const { key, record } of tryRecords(this.records(), 'codex-turn', (records) => records.all('codex-turn'), [])) {
      const work = toTurnWorkLine(record)
      if (work) turns.set(`${key} ${work.codexTurnId}`, spentTurn(key, work))
    }
    return [...turns.values()].filter((turn) => turn !== undefined)
  }

  public record(agentSessionId: string, rec: TurnWorkLine): void {
    this.runs.delete(agentSessionId)
    tryRecords(this.records(), 'codex-turn', (records) => records.append('codex-turn', agentSessionId, rec))
  }

  public planned(agentSessionId: string, rec: TurnWorkLine): void {
    this.runs.set(agentSessionId, rec)
  }

  public running(agentSessionId: string): Record<string, TurnWorkLine> {
    const rec = this.runs.get(agentSessionId)
    return rec ? { [rec.codexTurnId]: rec } : {}
  }

  public read(agentSessionId: string): Record<string, TurnWorkLine> {
    const kept = tryRecords(this.records(), 'codex-turn', (records) => records.list('codex-turn', agentSessionId).records, [])
    const work = kept.map(toTurnWorkLine).filter((rec) => rec !== undefined)
    return Object.fromEntries(work.map((rec) => [rec.codexTurnId, rec]))
  }

  public delete(agentSessionId: string): void {
    tryRecords(this.records(), 'codex-turn', (records) => records.delete('codex-turn', agentSessionId))
  }
}

export const codexTurnWorkStore = new CodexTurnWorkStore(sessionRecords)

function spentTurn(agentSessionId: string, { at, sessionId, spend, model, contextTokens }: TurnWorkLine): TokenTurnRecord | undefined {
  if (!spend || at === undefined || sessionId === undefined) return undefined
  return { at, sessionId, agentSessionId, ...spend, model, contextTokens }
}

function toTurnWorkLine(value: unknown): TurnWorkLine | undefined {
  if (!isRecord(value) || typeof value.codexTurnId !== 'string' || typeof value.tokens !== 'number') return undefined
  return {
    codexTurnId: value.codexTurnId,
    tokens: value.tokens,
    model: optionalString(value.model),
    reroutedFrom: optionalString(value.reroutedFrom),
    reroutedReason: value.reroutedReason === 'safety' || value.reroutedReason === 'other' ? value.reroutedReason : undefined,
    contextTokens: optionalNumber(value.contextTokens),
    contextWindow: optionalNumber(value.contextWindow),
    threadTokens: optionalNumber(value.threadTokens),
    at: optionalNumber(value.at),
    sessionId: optionalString(value.sessionId),
    spend: spendOf(value.spend),
    status: value.status === 'interrupted' || value.status === 'failed' ? value.status : undefined,
    plan: Array.isArray(value.plan) ? (value.plan as PlanStep[]) : undefined,
    planAfter: optionalString(value.planAfter)
  }
}

const spendOf = (v: unknown): TurnSpend | undefined =>
  isRecord(v) && typeof v.input === 'number' && typeof v.cachedInput === 'number' && typeof v.output === 'number'
    ? { input: v.input, cachedInput: v.cachedInput, output: v.output }
    : undefined

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const optionalString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)
const optionalNumber = (value: unknown): number | undefined => (typeof value === 'number' ? value : undefined)
