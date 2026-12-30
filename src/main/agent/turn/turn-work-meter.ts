// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import { TurnWorkTally, classifyUserFrame, frameAt, opensAsSummary, type TranscriptFrame } from '../../transcript'
import type { SdkMessage, SdkStreamEvent } from '../messages'

export type FinishedWork = Omit<Extract<AgentEvent, { type: 'turn.work' }>, 'type' | 'sessionId' | 'turnId'>

export class TurnWorkMeter {
  private tally: TurnWorkTally | undefined
  private opener: string | undefined
  private rider: string | undefined
  private wokeAt: number | undefined
  private wakeAfter = false
  private messageId: string | undefined

  public observe(msg: SdkMessage): void {
    const frame = msg as unknown as TranscriptFrame
    if (frame.parent_tool_use_id) return
    if (msg.type === 'stream_event') return this.streamed(msg.event)
    const at = frameAt(frame) ?? Date.now()
    if (msg.type === 'assistant') this.wakeTally()?.reply(frame.message, at)
    if (msg.type !== 'user') return
    const kind = opensAsSummary(frame) ? undefined : classifyUserFrame(frame)?.kind
    if (kind === 'prompt' || kind === 'approval') this.prompt(String(frame.uuid ?? ''), at, kind === 'prompt')
    else this.tally?.touch(at)
  }

  public woke(): void {
    if (this.tally) this.wakeAfter = true
    else this.wokeAt = Date.now()
  }

  public openingPrompt(): string | undefined {
    return this.opener
  }

  public take(): FinishedWork | undefined {
    const work = this.tally?.work()
    const promptId = this.rider
    this.tally = this.opener = this.rider = undefined
    this.wokeAt = this.wakeAfter ? Date.now() : undefined
    this.wakeAfter = false
    return work && { work, ...(promptId ? { promptId } : {}) }
  }

  private prompt(uuid: string, at: number | undefined, hasRow: boolean): void {
    if (this.tally) this.tally.touch(at)
    else {
      this.tally = new TurnWorkTally(at)
      this.opener = uuid
      this.wokeAt = undefined
    }
    if (hasRow) this.rider = uuid
  }

  private streamed(ev: SdkStreamEvent | undefined): void {
    if (ev?.type === 'message_start') this.messageId = ev.message?.id
    else if (ev?.type === 'message_delta' && this.messageId) this.tally?.count(this.messageId, ev.usage?.output_tokens)
  }

  private wakeTally(): TurnWorkTally | undefined {
    if (!this.tally && this.wokeAt !== undefined) this.tally = new TurnWorkTally(this.wokeAt)
    return this.tally
  }
}
