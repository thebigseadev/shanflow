// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RunWhy, ScheduledRun, ScheduleId, ScheduleNote } from '@shared/protocol'
import type { EngineHolds } from './engine-holds'
import { errorWhy, newRun } from './run-log'
import { isRepeat, type FireContext, type FireSlot, type RepeatTask } from './schedule-types'

type RepeatEnd = Extract<ScheduleNote, { kind: 'repeat-ended' }>['why']
type SessionReach = 'ended' | 'busy' | 'idle'
export type RepeatFire = 'fired' | 'waiting' | 'held' | 'ended'

interface WaitingFire {
  sessionId: string
  slot: FireSlot
}

const outdated = (slot: FireSlot, task: RepeatTask): boolean => slot.reason !== 'run-now' && slot.scheduledFor < task.enabledAt

export class RepeatFirer {
  private readonly waiting = new Map<ScheduleId, WaitingFire>()

  public constructor(
    private readonly ctx: FireContext,
    private readonly holds: EngineHolds
  ) {}

  public async due(task: RepeatTask, slot: FireSlot): Promise<RepeatFire> {
    const reach = this.reach(task)
    if (reach === 'ended') return 'ended'
    if (reach === 'busy') {
      this.waiting.set(task.id, { sessionId: task.target.sessionId, slot })
      return 'waiting'
    }
    const held = this.heldFor(task, slot)
    if (held) {
      this.ctx.book.logRun(task.id, { ...newRun(this.ctx, slot, 'not-started'), why: held })
      return 'held'
    }
    await this.fire(task, slot)
    return 'fired'
  }

  public sessionIdle(sessionId: string): void {
    for (const [id, wait] of [...this.waiting]) {
      if (wait.sessionId !== sessionId) continue
      this.waiting.delete(id)
      const task = this.ctx.book.get(id)
      if (task?.enabled && isRepeat(task) && !outdated(wait.slot, task)) void this.due(task, wait.slot)
    }
  }

  public dropWaiting(sessionId: string): void {
    for (const [id, wait] of this.waiting) if (wait.sessionId === sessionId) this.waiting.delete(id)
  }

  public end(id: ScheduleId, why: RepeatEnd): void {
    const task = this.ctx.book.get(id)
    if (!task || !isRepeat(task)) return
    this.ctx.book.remove(id)
    this.ctx.launcher.note(task.target.sessionId, { kind: 'repeat-ended', why, prompt: task.prompt, when: task.when })
  }

  public endIfExpired(task: RepeatTask): boolean {
    const expired = task.expiresAt !== undefined && this.ctx.now() >= task.expiresAt
    if (expired) this.end(task.id, 'expired')
    return expired
  }

  private reach(task: RepeatTask): SessionReach {
    if (this.endIfExpired(task)) return 'ended'
    const sessionId = task.target.sessionId
    switch (this.ctx.launcher.sessionState(sessionId)) {
      case 'gone':
        this.ctx.book.remove(task.id)
        return 'ended'
      case 'archived':
        return this.ended(task, 'archived')
      case 'bypass':
        if (task.lastEditedBy === 'agent' && !task.bypassApproved) return this.ended(task, 'bypass')
        return this.ctx.launcher.sessionBusy(sessionId) ? 'busy' : 'idle'
      case 'busy':
        return 'busy'
      case 'idle':
        return 'idle'
    }
  }

  private heldFor(task: RepeatTask, slot: FireSlot): RunWhy | undefined {
    if (slot.reason === 'run-now' || task.when.kind === 'once') return undefined
    const engine = this.ctx.launcher.repeatSession(task.target.sessionId)?.engine
    return engine && this.holds.heldFor(engine)
  }

  private ended(task: RepeatTask, why: RepeatEnd): SessionReach {
    this.end(task.id, why)
    return 'ended'
  }

  private async fire(task: RepeatTask, slot: FireSlot): Promise<void> {
    this.waiting.delete(task.id)
    const once = task.when.kind === 'once'
    if (once) this.ctx.book.remove(task.id)
    const run = { ...newRun(this.ctx, slot, 'running'), sessionId: task.target.sessionId }
    this.ctx.book.logRun(task.id, run)
    try {
      await this.ctx.launcher.fireRepeat(task, run, slot.attended)
    } catch (error) {
      const end = { outcome: 'failed', why: errorWhy(error), endedAt: this.ctx.now() } as const
      if (once) this.keepFailed(task, { ...run, ...end })
      else this.ctx.book.settleRun(task.id, run.id, end)
    }
  }

  private keepFailed(task: RepeatTask, run: ScheduledRun): void {
    if (this.ctx.launcher.sessionState(task.target.sessionId) === 'gone') return
    this.ctx.book.put(run.reason === 'run-now' ? task : { ...task, lastScheduledFor: run.scheduledFor })
    this.ctx.book.logRun(task.id, run)
  }
}
