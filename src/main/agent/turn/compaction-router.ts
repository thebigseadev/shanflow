// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CompactFacts, CompactInitiator } from '@shared/protocol'
import { logger } from '../../platform/logger'
import type { SdkMessage } from '../messages'
import type { StartTurnParams } from '../types'
import type { CompactBoundaryMsg, StatusMsg } from './sdk-frames'
import type { ContextMeter } from './context-meter'
import type { GenerationTracker } from './generations'

const rlog = logger('agent/turn')

export interface CompactionDeps {
  emit: StartTurnParams['emit']
  sessionId: string
  params: Pick<StartTurnParams, 'compactNote' | 'consumeAutoInitiator' | 'hasCeiling'>
  meter: Pick<ContextMeter, 'onCompactBoundary' | 'emitContextUsage'>
  generations: Pick<GenerationTracker, 'markCompacted'>
}

interface Compaction {
  facts: CompactFacts & { summary?: string }
  result?: 'success' | 'failed'
  ended?: true
}

export class CompactionRouter {
  private current: Compaction | undefined

  public constructor(private readonly deps: CompactionDeps) {}

  private get sessionId(): string {
    return this.deps.sessionId
  }

  public onStatus(msg: SdkMessage, live: boolean): void {
    const frame = msg as StatusMsg
    this.logStatus(frame)
    if (frame.status === 'compacting') {
      this.current = { facts: {} }
      if (live) this.deps.emit({ type: 'compaction.started', sessionId: this.sessionId })
    } else if (frame.compact_result && !this.current?.result)
      this.settle(frame.compact_result, frame.compact_error, live)
  }

  public onBoundary(msg: SdkMessage): void {
    this.deps.generations.markCompacted()
    const { compact_metadata: meta, uuid } = msg as CompactBoundaryMsg
    rlog.info(
      `[${this.sessionId.slice(0, 8)}] compaction boundary trigger=${meta?.trigger ?? '?'} pre=${meta?.pre_tokens ?? '?'} post=${meta?.post_tokens ?? '?'}`
    )
    const c = this.open()
    c.facts.initiator = this.initiator(meta?.trigger)
    if (meta?.pre_tokens !== undefined) c.facts.preTokens = meta.pre_tokens
    if (uuid) c.facts.checkpointUuid = uuid
    this.deps.meter.onCompactBoundary(meta?.post_tokens, meta?.pre_tokens)
    void this.deps.meter.emitContextUsage().then((size) => this.resize(c, meta?.post_tokens, size))
    this.endSuccess(c)
  }

  public onSummary(summary: string): void {
    this.open().facts.summary = this.deps.params.compactNote?.rules.shown(summary) ?? summary
  }

  private open(): Compaction {
    if (!this.current || this.current.ended) this.current = { facts: {} }
    return this.current
  }

  private initiator(trigger: 'manual' | 'auto' | undefined): CompactInitiator {
    const ours = this.deps.params.consumeAutoInitiator?.()
    if (ours) return ours
    if (trigger !== 'auto') return 'manual'
    return this.deps.params.hasCeiling?.() ? 'auto-cap' : 'auto-window'
  }

  private settle(result: 'success' | 'failed', error: string | undefined, live: boolean): void {
    const c = this.open()
    c.result = result
    if (result === 'success') return this.endSuccess(c)
    this.end(c)
    if (!live) return
    this.deps.emit({
      type: 'compaction.ended',
      sessionId: this.sessionId,
      result: 'failed',
      ...(c.facts.initiator ? { initiator: c.facts.initiator } : {}),
      ...(error ? { error } : {})
    })
  }

  private end(c: Compaction): void {
    c.ended = true
    this.deps.params.compactNote?.rules.ended()
  }

  private endSuccess(c: Compaction): void {
    if (c.ended || c.result !== 'success' || !c.facts.initiator) return
    this.end(c)
    this.deps.emit({ type: 'compaction.ended', sessionId: this.sessionId, result: 'success', ...c.facts })
  }

  private resize(c: Compaction, post: number | undefined, size: number | undefined): void {
    const pre = c.facts.preTokens
    if (pre === undefined || size === undefined || size === post) return
    if (!c.ended) {
      c.facts.postTokens = size
      return
    }
    this.deps.emit({ type: 'compaction.resized', sessionId: this.sessionId, preTokens: pre, postTokens: size })
  }

  private logStatus({ status, compact_result, compact_error }: StatusMsg): void {
    if (compact_result === 'failed')
      rlog.warn(`[${this.sessionId.slice(0, 8)}] compaction FAILED: ${compact_error ?? 'unknown'}`)
    else if (compact_result === 'success') rlog.info(`[${this.sessionId.slice(0, 8)}] compaction succeeded`)
    else rlog.debug(`[${this.sessionId.slice(0, 8)}] status: ${status ?? 'null'}`)
  }
}
