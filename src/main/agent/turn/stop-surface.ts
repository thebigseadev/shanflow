// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Query, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type { InputQueue } from '../../input-queue'
import { logger } from '../../platform/logger'
import type { StartTurnParams } from '../types'
import { stopBackgroundTasks, type BackgroundTaskTracker, type StopTaskHandle } from './background-tasks'
import type { GenerationTracker } from './generations'
import type { HeldNotices } from './held-notices'
import type { MessageRouter } from './route'

const CLOSE_ABORT_GRACE_MS = 2000

const tlog = logger('agent/turn')

export type AbortReason = 'stopped' | 'evicted' | 'killed'

export interface StopDeps {
  sessionId: string
  emit: StartTurnParams['emit']
  handle: () => Query | undefined
  input: InputQueue<SDKUserMessage>
  abort: AbortController
  generations: GenerationTracker
  router: Pick<MessageRouter, 'suspend' | 'streamingPartial' | 'openingPrompt'>
  bgTasks: Pick<BackgroundTaskTracker, 'planWork'>
  notices: Pick<HeldNotices, 'expect'>
  onInterruptedPartial: StartTurnParams['onInterruptedPartial']
}

export class StopSurface {
  public constructor(private readonly deps: StopDeps) {}

  public async interrupt(): Promise<void> {
    if (this.deps.input.isHeld()) {
      const dropped = this.deps.input.discardBuffered().length
      tlog.info(
        `[${this.deps.sessionId.slice(0, 8)}] Stop pre-release — ${dropped} undelivered message(s) discarded; parking warm`
      )
      this.announceInterrupted()
      this.deps.generations.complete('undelivered')
      return
    }
    const stopped = this.deps.generations.requestStop()
    this.announceInterrupted()
    this.deps.router.suspend()
    try {
      await this.deps.handle()?.interrupt()
    } catch {
      if (stopped !== undefined && this.deps.generations.headTurnId() === stopped) this.abort('stopped')
    }
  }

  public announceInterrupted(): void {
    if (!this.deps.generations.claimInterruptAnnounce()) return
    const { id, text } = this.deps.router.streamingPartial()
    if (id && text.trim()) this.deps.onInterruptedPartial?.(id, text)
    const prompt = this.deps.router.openingPrompt()
    this.deps.emit({
      type: 'turn.interrupted',
      sessionId: this.deps.sessionId,
      turnId: this.deps.generations.currentTurnId(),
      ...(prompt !== undefined ? { checkpointUuid: prompt } : {})
    })
  }

  public onCommandLifecycle(state: string, uuid: string): void {
    const g = this.deps.generations
    if (!g.headStopRequested() || g.queuedHeadUuid() !== uuid) return
    const tag = this.deps.sessionId.slice(0, 8)
    if (state === 'started') {
      tlog.info(`[${tag}] Stop landed before the prompt began; interrupting it now`)
      const handle = this.deps.handle()
      void handle?.interrupt().catch(() => {})
      return
    }
    if (state !== 'cancelled') return
    tlog.info(`[${tag}] Stop cancelled the queued prompt; parking warm`)
    g.complete('undelivered')
  }

  public close(): void {
    this.deps.input.close()
    const graceTimer = setTimeout(() => this.abort('evicted'), CLOSE_ABORT_GRACE_MS)
    graceTimer.unref?.()
    this.deps.abort.signal.addEventListener('abort', () => clearTimeout(graceTimer), { once: true })
  }

  public abort(reason: AbortReason): void {
    this.deps.abort.abort(reason)
  }

  public stopBackgroundTask(taskId: string): Promise<void> {
    return this.stopTasks([taskId])
  }

  public endBackgroundAgents(): Promise<void> {
    const ids = this.deps.bgTasks.planWork()
    this.deps.notices.expect(ids)
    return this.stopTasks(ids)
  }

  private async stopTasks(ids: string[]): Promise<void> {
    const tag = this.deps.sessionId.slice(0, 8)
    await stopBackgroundTasks(this.deps.handle() as unknown as StopTaskHandle | undefined, ids, {
      info: (m) => tlog.info(`[${tag}] ${m}`),
      warn: (m) => tlog.warn(`[${tag}] ${m}`)
    })
  }
}
