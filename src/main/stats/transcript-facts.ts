// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ServiceTier } from '@shared/pricing'
import { modelLabelFromRaw } from '@shared/protocol'
import {
  classifyQueuedCommandFrame,
  classifyUserFrame,
  isKeptCopy,
  transcriptFrames,
  type ClassifiedUserFrame,
  type FrameMessage,
  type TranscriptFrame
} from '../transcript'
import { resumeTranscriptFrames, streamTranscriptFrames, type LineFilter, type ScanCursor } from '../transcript/stream'
import { keepFactsLine, keepTokenLine } from './facts-line-filter'
import { packUuids, unpackUuids, type PackedUuids } from './uuid-set'

export { yieldToEventLoop, type ScanCursor } from '../transcript/stream'

export interface CycleFact {
  prompts: number
  closedAt: number | null
  model: string | null
  trigger?: 'auto' | 'manual'
  preTokens?: number
  afterTokens?: number
}

export type FramedAs = 'nested' | 'scheduled'

export interface TokenTurn {
  at: number
  tokens: number
  model: string | null
  cacheRead: number
  inputTotal: number
  cacheWrite?: number
  cacheWrite1h?: number
  promptTokens?: number
  serviceTier?: ServiceTier
  messageId?: string
}

export interface SessionFacts {
  cycles: CycleFact[]
  lastAssistantAt: number
  currentModel: string | null
  tokenTurns: TokenTurn[]
  promptsAt: number[]
  framedAs?: FramedAs
}

export interface AccumulatorState {
  facts: SessionFacts
  carry: AccumulatorCarry
}

export interface AccumulatorCarry {
  tokensOnly: boolean
  cycleModel: string | null
  lastTs: number
  awaitingAfter: number | null
  framed?: FramedAs | null
  seenUuids: PackedUuids
}

function getTs(obj: { timestamp?: unknown }): number {
  const t = obj.timestamp
  if (typeof t === 'string') {
    const ms = Date.parse(t)
    return Number.isNaN(ms) ? 0 : ms
  }
  if (typeof t === 'number') return t
  return 0
}

function promptOf(obj: TranscriptFrame): ClassifiedUserFrame | null {
  const c = classifyUserFrame(obj) ?? classifyQueuedCommandFrame(obj)
  return c !== null && c.kind === 'prompt' && !c.onlyImages ? c : null
}

function framedAs(prompt: ClassifiedUserFrame): FramedAs | undefined {
  const nest = prompt.nest
  if (nest?.kind === 'brief') return 'nested'
  return nest?.kind === 'scheduled' && !nest.repeat ? 'scheduled' : undefined
}

function boundaryOf(frame: TranscriptFrame): Pick<CycleFact, 'trigger' | 'preTokens'> {
  const meta = frame.compactMetadata
  const out: Pick<CycleFact, 'trigger' | 'preTokens'> = {}
  const trigger = meta?.trigger
  if (trigger === 'auto' || trigger === 'manual') out.trigger = trigger
  if (typeof meta?.preTokens === 'number') out.preTokens = meta.preTokens
  return out
}

function usageOf(message: FrameMessage | undefined, model: string | null, at: number): TokenTurn | null {
  const u = message?.usage
  if (!u || typeof u !== 'object') return null
  const cacheWrite = u.cache_creation_input_tokens ?? 0
  const inputTotal = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + cacheWrite
  const tok = inputTotal + (u.output_tokens ?? 0)
  if (tok <= 0) return null
  const id = message?.id
  const messageId = typeof id === 'string' && id ? { messageId: id } : {}
  const cacheWrite1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0
  return { at, tokens: tok, model, cacheRead: u.cache_read_input_tokens ?? 0, inputTotal, cacheWrite, cacheWrite1h, ...messageId }
}

function modelOf(frame: TranscriptFrame): string | null {
  const m = frame.message?.model
  return typeof m === 'string' && m ? modelLabelFromRaw(m) : null
}

export class FactsAccumulator {
  private readonly cycles: CycleFact[] = []
  private readonly tokenTurns: TokenTurn[] = []
  private readonly turnIndex = new Map<string, number>()
  private readonly promptsAt: number[] = []
  private readonly seenUuids = new Set<string>()
  private prompts = 0
  private cycleModel: string | null = null
  private lastModelEver: string | null = null
  private lastAssistantAt = 0
  private lastTs = 0
  private memo: SessionFacts | null = null
  private framed: FramedAs | null | undefined
  private awaitingAfter: number | null = null

  public constructor(public readonly tokensOnly = false) {}

  public static fromState({ facts, carry }: AccumulatorState): FactsAccumulator {
    const acc = new FactsAccumulator(carry.tokensOnly)
    acc.restore(facts, carry)
    return acc
  }

  public state(): AccumulatorState {
    const carry: AccumulatorCarry = {
      tokensOnly: this.tokensOnly,
      cycleModel: this.cycleModel,
      lastTs: this.lastTs,
      awaitingAfter: this.awaitingAfter,
      ...(this.framed === undefined ? {} : { framed: this.framed }),
      seenUuids: packUuids(this.seenUuids)
    }
    return { facts: this.snapshot(), carry }
  }

  private restore(facts: SessionFacts, carry: AccumulatorCarry): void {
    const closed = facts.cycles.slice(0, -1)
    for (const cycle of closed) this.cycles.push(cycle)
    this.prompts = facts.cycles[closed.length]?.prompts ?? 0
    for (const turn of facts.tokenTurns) {
      if (turn.messageId !== undefined) this.turnIndex.set(turn.messageId, this.tokenTurns.length)
      this.tokenTurns.push(turn)
    }
    for (const at of facts.promptsAt) this.promptsAt.push(at)
    for (const uuid of unpackUuids(carry.seenUuids)) this.seenUuids.add(uuid)
    this.lastAssistantAt = facts.lastAssistantAt
    this.lastModelEver = facts.currentModel
    this.cycleModel = carry.cycleModel
    this.lastTs = carry.lastTs
    this.awaitingAfter = carry.awaitingAfter
    this.framed = carry.framed
  }

  public feed(frame: TranscriptFrame): void {
    if (isKeptCopy(frame) || this.seen(frame)) return
    this.memo = null
    const ts = getTs(frame)
    if (frame.isSidechain || this.tokensOnly) {
      if (frame.type === 'assistant') this.addTurn(frame.message, modelOf(frame), ts || this.lastTs)
      return
    }
    if (ts) this.lastTs = ts
    if (frame.type === 'assistant') this.feedAssistant(frame, ts)
    else if (frame.type === 'system' && frame.subtype === 'compact_boundary') this.closeCycle(frame, ts)
    else this.countPrompt(frame, ts)
  }

  private seen(frame: TranscriptFrame): boolean {
    const uuid = frame.uuid
    if (typeof uuid !== 'string' || !uuid) return false
    if (this.seenUuids.has(uuid)) return true
    this.seenUuids.add(uuid)
    return false
  }

  private feedAssistant(frame: TranscriptFrame, ts: number): void {
    const label = modelOf(frame)
    if (label) {
      this.cycleModel = label
      this.lastModelEver = label
    }
    if (ts) this.lastAssistantAt = ts
    const turn = this.addTurn(frame.message, this.cycleModel, ts || this.lastTs)
    if (turn) this.closeAfter(turn)
  }

  private addTurn(message: FrameMessage | undefined, model: string | null, at: number): TokenTurn | null {
    const turn = usageOf(message, model, at)
    if (!turn) return null
    const index = turn.messageId === undefined ? undefined : this.turnIndex.get(turn.messageId)
    if (index !== undefined) {
      this.tokenTurns[index] = turn
      return turn
    }
    if (turn.messageId !== undefined) this.turnIndex.set(turn.messageId, this.tokenTurns.length)
    this.tokenTurns.push(turn)
    return turn
  }

  private closeCycle(frame: TranscriptFrame, ts: number): void {
    this.cycles.push({ prompts: this.prompts, closedAt: ts || this.lastTs || null, model: this.cycleModel, ...boundaryOf(frame) })
    this.awaitingAfter = this.cycles.length - 1
    this.prompts = 0
    this.cycleModel = null
  }

  private closeAfter(turn: TokenTurn): void {
    const at = this.awaitingAfter
    if (at === null) return
    const cycle = this.cycles[at]
    if (cycle) this.cycles[at] = { ...cycle, afterTokens: turn.inputTotal }
    this.awaitingAfter = null
  }

  private countPrompt(frame: TranscriptFrame, ts: number): void {
    const prompt = promptOf(frame)
    if (!prompt) return
    if (this.framed === undefined) this.framed = framedAs(prompt) ?? null
    this.prompts++
    const at = ts || this.lastTs
    if (at) this.promptsAt.push(at)
  }

  public snapshot(): SessionFacts {
    if (!this.memo) {
      this.memo = {
        cycles: [...this.cycles, { prompts: this.prompts, closedAt: null, model: this.cycleModel ?? this.lastModelEver }],
        lastAssistantAt: this.lastAssistantAt,
        currentModel: this.lastModelEver,
        tokenTurns: [...this.tokenTurns],
        promptsAt: [...this.promptsAt],
        ...(this.framed ? { framedAs: this.framed } : {})
      }
    }
    return this.memo
  }
}

export function segmentTranscript(raw: string): SessionFacts {
  const acc = new FactsAccumulator()
  for (const frame of transcriptFrames(raw)) acc.feed(frame)
  return acc.snapshot()
}

const lineFilter = (acc: FactsAccumulator): LineFilter => (acc.tokensOnly ? keepTokenLine : keepFactsLine)

export function scanTranscriptFacts(file: string, acc: FactsAccumulator): Promise<ScanCursor> {
  return streamTranscriptFrames(file, (frame) => acc.feed(frame), lineFilter(acc))
}

export function resumeTranscriptFacts(
  file: string,
  acc: FactsAccumulator,
  cursor: ScanCursor
): Promise<ScanCursor | null> {
  return resumeTranscriptFrames(file, cursor, (frame) => acc.feed(frame), lineFilter(acc))
}
