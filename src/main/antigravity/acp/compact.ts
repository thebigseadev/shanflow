// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { compactAtFor, engineFirePoint, type AgentEvent, type CompactInitiator } from '@shared/protocol'
import { atomicWriteSync } from '../../platform/atomic-write'
import type { HistoryCache } from '../history-cache'
import { isUserStep, type ItemBase } from '../item-ids'
import type { PromptLedger } from '../ledger'
import { COMPACT_MARK } from '../steps'
import type { StepFinal } from '../step-types'
import type { AgyTurnRecord, RecordedCompaction } from '../turn-record'
import { kindOf, type RunKind } from '../conversation'
import type { TurnRecords } from '../turn-records'
import type { AgyProfile } from './agy-profile'
import type { AcpNormalizer } from './normalize'
import type { ContentBlock, SessionUpdate } from './wire/types'

export type CompactionUpdate = Extract<SessionUpdate, { sessionUpdate: 'compaction_update' | 'compaction_summary_chunk' }>

export const isCompactionUpdate = (u: SessionUpdate): u is CompactionUpdate =>
  u.sessionUpdate === 'compaction_update' || u.sessionUpdate === 'compaction_summary_chunk'

export const autoCompactAt = (size: number, ratio: number): number => Math.floor(size * ratio)

export const agyFireAt = (size: number, compactAt: number | undefined, ratio: number): number =>
  engineFirePoint(compactAtFor('antigravity', compactAt, size), size) ?? autoCompactAt(size, ratio)

export const agyStartLimit = (compactAt: number | undefined, window: number): number | undefined =>
  window ? engineFirePoint(compactAtFor('antigravity', compactAt, window), window) : compactAt || undefined

export class AgyWindows {
  private readonly byModel: Map<string, number>

  public constructor(private readonly file?: string) {
    this.byModel = new Map(file ? readWindows(file) : [])
  }

  public learn(model: string | undefined, size: number): void {
    const key = model ?? ''
    if (size <= 0 || this.byModel.get(key) === size) return
    this.byModel.set(key, size)
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      atomicWriteSync(this.file, JSON.stringify(Object.fromEntries(this.byModel)))
    } catch {
    }
  }

  public of(model: string | undefined): number {
    return this.byModel.get(model ?? '') ?? 0
  }
}

function readWindows(file: string): Array<[string, number]> {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    return Object.entries(raw).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0)
  } catch {
    return []
  }
}

export const AGY_COMPACT_ENV = 'AGY_CLI_AUTO_COMPACT_OVERRIDE'

export function runKindOf(prompt: string, profile: Pick<AgyProfile, 'compact'>): RunKind {
  const kind = kindOf(prompt)
  return kind === 'compact' && !profile.compact.viaCommand ? 'turn' : kind
}

const textOf = (blocks: readonly ContentBlock[]): string => blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')

export interface AcpCompactHost {
  readonly sessionId: string
  readonly turnId: string
  readonly prompt: string
  readonly records: TurnRecords
  readonly cache: HistoryCache
  readonly ledger: PromptLedger
  readonly normalizer: AcpNormalizer
  cid(): string
  emit(e: AgentEvent): void
  system(text: string): void
  divider(): void
  consumeAutoInitiator?: (() => 'auto-ttl' | undefined) | undefined
}

export class AcpCompaction {
  private readonly initiator: CompactInitiator
  private pre: number | undefined
  private fill: number | undefined
  private post: number | undefined
  private resizeFrom: number | undefined
  private summary = ''
  private summaryOf: string | undefined
  private failure: { error?: string } | undefined
  private finished = false
  private reported = false
  private done: RecordedCompaction | undefined

  public constructor(
    private readonly host: AcpCompactHost,
    private readonly manual: boolean
  ) {
    this.initiator = manual ? (host.consumeAutoInitiator?.() ?? 'manual') : 'auto-window'
  }

  public get compacted(): boolean {
    return this.done !== undefined
  }

  public get summaryText(): string | undefined {
    return this.summary || undefined
  }

  public begin(): boolean {
    this.emit({ type: 'compaction.started', sessionId: this.host.sessionId, initiator: this.initiator })
    const fill = this.recordedFill()
    this.pre = fill || undefined
    if (fill !== undefined) return true
    this.reported = true
    this.emit({ type: 'compaction.ended', sessionId: this.host.sessionId, result: 'skipped', initiator: this.initiator })
    return false
  }

  public trigger(): void {
    const { host } = this
    const base = lastUserBase(host.cache.get(host.cid()) ?? [], host.ledger)
    if (base) host.normalizer.continueFrom(base)
    const focus = focusOf(host.prompt)
    host.system(`[Message] sender=automated_trigger ${COMPACT_MARK}: the user asked to compact the conversation now.${focus ? ` Keep in the summary: ${focus}.` : ''}`)
  }

  public accept(update: CompactionUpdate): void {
    if (update.sessionUpdate === 'compaction_summary_chunk') return this.chunk(update)
    if (update.summary !== undefined) this.summary = update.summary ? textOf(update.summary) : ''
    if (update.status === 'completed') this.complete()
    else if (update.status !== 'in_progress') this.failure = update.error ? { error: update.error } : {}
  }

  public usage(used: number): void {
    this.fill = used
    if (!this.finished) return
    this.post = used
    if (this.resizeFrom === undefined) return
    this.emit({ type: 'compaction.resized', sessionId: this.host.sessionId, preTokens: this.resizeFrom, postTokens: used })
    this.resizeFrom = undefined
  }

  public finish(completed: boolean, why?: string): void {
    if (!this.manual || this.reported) return
    if (why) this.failure ??= { error: why }
    if (completed && !this.finished && !this.failure) this.complete()
    this.report()
  }

  public contextAfter(turnFill: number | undefined): number | undefined {
    if (!this.manual) return turnFill
    return this.done && (this.post ?? 0)
  }

  public record(rec: AgyTurnRecord): AgyTurnRecord {
    if (!this.manual) return rec.compaction ? { ...rec, compaction: { ...rec.compaction, ...this.sizes() } } : rec
    const anchor = this.host.ledger.entries().at(-1)?.anchor ?? rec.anchor
    return { ...rec, kind: 'compact', anchor, ...(this.done ? { compaction: this.done } : {}) }
  }

  private chunk(update: Extract<CompactionUpdate, { sessionUpdate: 'compaction_summary_chunk' }>): void {
    if (this.summaryOf !== update.compactionId) this.summary = ''
    this.summaryOf = update.compactionId
    if (update.content.type === 'text') this.summary += update.content.text
  }

  private complete(): void {
    this.finished = true
    this.pre ??= this.fill ?? this.recordedFill()
    this.host.divider()
    if (this.manual) return
    this.resizeFrom = this.pre
    const { sessionId } = this.host
    const initiator = 'auto-window'
    this.emit({ type: 'compaction.started', sessionId, initiator })
    this.emit({ type: 'compaction.ended', sessionId, result: 'success', initiator, summary: this.summary, ...this.sizes() })
  }

  private report(): void {
    this.reported = true
    const { sessionId } = this.host
    const stepItemId = this.host.normalizer.compactionItemId
    if (!this.finished || stepItemId === undefined) {
      return this.emit({ type: 'compaction.ended', sessionId, result: 'failed', initiator: this.initiator, ...this.failure })
    }
    const facts = this.sizes()
    this.done = { stepItemId, summary: this.summary, initiator: this.initiator, ...facts }
    this.emit({ type: 'compaction.ended', sessionId, result: 'success', initiator: this.initiator, summary: this.summary, ...facts })
  }

  private sizes(): { preTokens?: number; postTokens?: number } {
    return { ...(this.pre !== undefined ? { preTokens: this.pre } : {}), ...(this.post !== undefined ? { postTokens: this.post } : {}) }
  }

  private recordedFill(): number | undefined {
    return this.host.records.read(this.host.cid()).findLast((r) => r.contextTokens !== undefined)?.contextTokens
  }

  private emit(e: AgentEvent): void {
    this.host.emit(e)
  }
}

export const focusOf = (prompt: string): string | null => prompt.trim().slice('/compact'.length).trim() || null

export function lastUserBase(steps: readonly StepFinal[], ledger: PromptLedger): ItemBase | undefined {
  const users = steps.filter(isUserStep)
  const last = users.at(-1)
  if (!last) return undefined
  return { anchor: ledger.entries()[users.length - 1]?.anchor ?? last.id, index: last.index }
}
