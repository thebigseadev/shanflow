// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../../platform/logger'
import type { PushPromptParams } from '../../ports'
import type { RunKind } from '../conversation'
import type { AgyTurnEnd } from '../errors'
import { promptBlocks } from './prompt'
import { endOf } from './run-end'
import type { Live } from './run-deps'
import { sleep, STOP_TIMINGS } from './stop'
import type { ContentBlock, PromptResult, Usage } from './wire/types'

export const STALL_MS = 30_000
const COMPACT_STALLS = 6
export const stallMsOf = (kind: RunKind, stallMs = STALL_MS): number => (kind === 'compact' ? COMPACT_STALLS * stallMs : stallMs)

export const RETRY_MS = 3_000

export const RETRY_PROMPT = 'Continue.'

export interface PromptHost {
  isEnded(): boolean
  running(): boolean
  mark(phase: string): void
  end(end: AgyTurnEnd, result?: PromptResult): void
  endFailed(err: unknown): void
  notice(text: string, about?: 'images'): void
  passing(end: AgyTurnEnd): boolean
  retrying(delayMs: number): void
  stallMs?: number | undefined
  retryMs?: number | undefined
  cancelWaitMs?: number | undefined
}

export const IMAGES_LEFT_OUT = 'Antigravity doesn’t take images here, so the attached images weren’t sent.'

const log = logger('antigravity/acp-run')

export class AcpPrompts {
  private outstanding = 0
  private firstResult: PromptResult | undefined
  private carryPending = false
  private first: { live: Live; blocks: ContentBlock[]; request: Promise<PromptResult> } | undefined
  private dropped: Promise<PromptResult> | undefined
  private stall: ReturnType<typeof setTimeout> | undefined
  private retried = false
  private spentBefore: Usage | null | undefined

  public constructor(private readonly host: PromptHost) {}

  public expectCarry(): void {
    this.carryPending = true
  }

  public accepted({ session }: Live): void {
    if (!this.carryPending) return
    this.carryPending = false
    session.saveMeta({ pendingCarry: undefined })
  }

  public send(live: Live, blocks: ContentBlock[], steer?: string): void {
    const { session } = live
    this.outstanding++
    const request = session.conn.request<PromptResult>('session/prompt', { sessionId: session.acpSessionId, prompt: blocks })
    if (steer === undefined && !this.first) {
      this.first = { live, blocks, request }
      this.stall = setTimeout(() => void this.resend(), this.host.stallMs ?? STALL_MS)
      this.stall.unref?.()
    }
    void request.then(
      (result) => this.settled(request, () => this.answered(live, result, steer === undefined)),
      (err: unknown) => this.settled(request, () => this.rejected(err, steer))
    )
  }

  public heard(): void {
    clearTimeout(this.stall)
  }

  public steer(live: Live, p: PushPromptParams): void {
    const takesImages = !!live.session.conn.caps.promptCapabilities?.image
    const { blocks, imagesLeftOut } = promptBlocks({ text: p.prompt, images: p.images ?? [], carry: undefined, takesImages })
    if (imagesLeftOut) this.host.notice(IMAGES_LEFT_OUT, 'images')
    this.send(live, blocks, p.prompt)
  }

  private async resend(): Promise<void> {
    const first = this.first
    if (!first || this.outstanding !== 1 || !this.host.running()) return
    this.host.mark('sent again')
    this.dropped = first.request
    this.outstanding--
    first.live.session.conn.notify('session/cancel', { sessionId: first.live.session.acpSessionId })
    await Promise.race([first.request.catch(() => undefined), sleep(this.host.cancelWaitMs ?? STOP_TIMINGS.cancelGraceMs)])
    if (this.host.running()) this.send(first.live, first.blocks)
    else this.host.end({ end: 'interrupted' })
  }

  private settled(request: Promise<PromptResult>, then: () => void): void {
    if (request === this.first?.request) this.heard()
    if (request !== this.dropped) then()
  }

  private answered(live: Live, result: PromptResult, first: boolean): void {
    this.outstanding--
    if (this.host.isEnded()) return
    this.accepted(live)
    if (first) this.firstResult = result
    if (result.stopReason === 'cancelled') return this.host.end({ end: 'interrupted' }, result)
    this.endWhenDrained()
  }

  private rejected(err: unknown, steer: string | undefined): void {
    this.outstanding--
    if (this.host.isEnded()) return
    if (steer === undefined) return this.host.endFailed(err)
    log.warn(`a steer was not taken: ${err instanceof Error ? err.message : String(err)}`)
    this.host.notice(`Antigravity didn’t take your message “${steer}”; send it again.`)
    this.endWhenDrained()
  }

  private endWhenDrained(): void {
    if (this.outstanding > 0 || !this.firstResult) return
    const end = endOf(this.firstResult.stopReason)
    if (!this.retried && this.first && this.host.passing(end)) return void this.retry(this.first.live)
    const usage = this.spentBefore && addUsage(this.spentBefore, this.firstResult.usage)
    this.host.end(end, usage ? { ...this.firstResult, usage } : this.firstResult)
  }

  private async retry(live: Live): Promise<void> {
    this.retried = true
    this.spentBefore = this.firstResult?.usage
    this.firstResult = undefined
    this.first = undefined
    const delayMs = this.host.retryMs ?? RETRY_MS
    log.info(`Google's side dropped the turn; trying once more in ${delayMs} ms`)
    this.host.mark('retry')
    live.pipeline.retried()
    this.host.retrying(delayMs)
    await sleep(delayMs)
    if (this.host.isEnded()) return
    if (this.host.running()) this.send(live, [{ type: 'text', text: RETRY_PROMPT }])
    else this.host.end({ end: 'interrupted' })
  }
}

const USAGE_KEYS = ['inputTokens', 'outputTokens', 'totalTokens', 'thoughtTokens', 'cachedReadTokens'] as const

function addUsage(a: Usage, b: Usage | null | undefined): Usage {
  const out: Usage = {}
  for (const k of USAGE_KEYS) if (a[k] !== undefined || b?.[k] !== undefined) out[k] = (a[k] ?? 0) + (b?.[k] ?? 0)
  return out
}
