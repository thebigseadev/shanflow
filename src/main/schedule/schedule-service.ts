// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEngine,
  RunNowResult,
  RunWhy,
  ScheduleDraft,
  ScheduledTask,
  ScheduleId,
  ScheduleView
} from '@shared/protocol'
import { missedSlot } from '@shared/schedule-time'
import { EngineHolds } from './engine-holds'
import { RepeatFirer } from './repeat-firer'
import { hasRunning, withQuitRuns } from './run-log'
import { ScheduleBook } from './schedule-book'
import { planSave } from './schedule-rules'
import { nextFireAt, scanFloor, toView } from './schedule-views'
import { TaskFirer } from './task-firer'
import type { UsageCounter } from '../ports/usage-counter'
import {
  isRepeat,
  ScheduleError,
  type FireContext,
  type FireMode,
  type FireSlot,
  type RepeatTask,
  type SavePlan,
  type SaveSource,
  type ScheduleServiceDeps,
  type TurnFacts
} from './schedule-types'

export {
  ScheduleError,
  type FireMode,
  type SavePlan,
  type SaveSource,
  type ScheduleServiceDeps,
  type TurnFacts
} from './schedule-types'

const MAX_LAUNCHES_PER_TICK = 3
const SAVED_FROM = { user: 'form', agent: 'agent', loop: 'loop' } as const
const RUNS_IN = { 'new-session': 'new-session', 'kept-session': 'kept-session', session: 'same-session' } as const
const NOT_FOUND = 'That schedule is gone.'
const REPEAT_ENDED = 'That repeat has ended.'

export class ScheduleService {
  private readonly book: ScheduleBook
  private readonly ctx: FireContext
  private readonly holds: EngineHolds
  private readonly tasks: TaskFirer
  private readonly repeats: RepeatFirer
  private firing = false
  private catchUpLeft = false
  private readonly usage: UsageCounter | undefined

  public constructor(deps: ScheduleServiceDeps) {
    const now = deps.now ?? Date.now
    this.usage = deps.usage
    this.book = new ScheduleBook(deps.store, deps.notifier, () => deps.emit(this.list()))
    this.ctx = { book: this.book, launcher: deps.launcher, now, newId: deps.newId ?? (() => crypto.randomUUID()) }
    this.holds = new EngineHolds(now)
    this.tasks = new TaskFirer(this.ctx, this.holds)
    this.repeats = new RepeatFirer(this.ctx, this.holds)
  }

  public list(): ScheduleView[] {
    const now = this.ctx.now()
    return this.book.all().map((t) => this.toView(t, now))
  }

  public runningIn(sessionId: string): string[] {
    return this.book.runningIn(sessionId)
  }

  public view(id: ScheduleId): ScheduleView | undefined {
    const task = this.book.get(id)
    return task && this.toView(task, this.ctx.now())
  }

  public plan(draft: ScheduleDraft, source: SaveSource): SavePlan {
    const before = draft.id === undefined ? undefined : this.book.get(draft.id)
    if (draft.id !== undefined && !before) throw new ScheduleError(NOT_FOUND, 'not-found')
    return planSave(draft, source, { launcher: this.ctx.launcher, now: this.ctx.now(), newId: this.ctx.newId, before })
  }

  public save(draft: ScheduleDraft, source: SaveSource): ScheduleView {
    const { task, before } = this.plan(draft, source)
    const saved = source === 'loop' ? { ...task, lastScheduledFor: task.enabledAt } : task
    this.book.put(saved)
    if (!before) this.usage?.count('schedule.created', { from: SAVED_FROM[source], runs: RUNS_IN[saved.target.kind] })
    if (source === 'loop' && isRepeat(saved)) {
      const first: FireSlot = { scheduledFor: saved.enabledAt, reason: 'scheduled', attended: true }
      void Promise.resolve().then(() => this.repeats.due(saved, first))
    }
    return this.toView(saved, this.ctx.now())
  }

  public delete(id: ScheduleId): void {
    const task = this.book.get(id)
    if (!task) return
    if (!isRepeat(task)) this.tasks.archiveRuns(id)
    this.book.remove(id)
  }

  public endRepeat(id: ScheduleId, why: 'expired' | 'archived' | 'bypass' | 'agent'): void {
    this.repeats.end(id, why)
  }

  public setEnabled(id: ScheduleId, enabled: boolean): void {
    const task = this.book.get(id)
    if (!task) throw new ScheduleError(NOT_FOUND, 'not-found')
    if (task.enabled === enabled) return
    this.book.put({ ...task, enabled, enabledAt: enabled ? this.ctx.now() : task.enabledAt })
  }

  public async runNow(id: ScheduleId): Promise<RunNowResult> {
    const task = this.book.get(id)
    if (!task) throw new ScheduleError(NOT_FOUND, 'not-found')
    if (this.keptExpired(task)) throw new ScheduleError(REPEAT_ENDED, 'not-found')
    if (!isRepeat(task)) return this.tasks.runNow(task)
    const fired = await this.repeats.due(task, { scheduledFor: this.ctx.now(), reason: 'run-now' })
    if (fired === 'ended') throw new ScheduleError(REPEAT_ENDED, 'not-found')
    return { started: true, sessionId: task.target.sessionId }
  }

  public async fireDue(mode: FireMode): Promise<void> {
    if (this.firing) return
    this.firing = true
    try {
      const catchUp = mode === 'catch-up' || this.catchUpLeft
      const finished = await this.fireAll(catchUp ? 'catch-up' : 'normal')
      this.catchUpLeft = catchUp && !finished
    } finally {
      this.firing = false
    }
  }

  public turnEnded(sessionId: string, facts: TurnFacts): void {
    this.holds.feed(facts)
    this.book.settleRuns(facts.runs, { outcome: facts.outcome, why: facts.why, gist: facts.gist, endedAt: this.ctx.now() })
    if (facts.outcome === 'stopped') this.repeats.dropWaiting(sessionId)
    else this.repeats.sessionIdle(sessionId)
  }

  public sessionIdle(sessionId: string): void {
    this.repeats.sessionIdle(sessionId)
  }

  public sessionRemoved(sessionId: string): void {
    for (const t of this.repeatsIn(sessionId)) this.book.remove(t.id)
  }

  public sessionArchived(sessionId: string): void {
    for (const t of this.repeatsIn(sessionId)) this.repeats.end(t.id, 'archived')
  }

  public removeForProjects(projectIds: string[]): number {
    const doomed = this.inProjects(projectIds)
    for (const t of doomed) this.book.remove(t.id)
    return doomed.length
  }

  public countForProjects(projectIds: string[]): number {
    return this.inProjects(projectIds).length
  }

  public quitFacts(): { scheduled: number; scheduledNext?: number } {
    const now = this.ctx.now()
    const next = this.book
      .all()
      .map((t) => nextFireAt(t, now))
      .filter((at): at is number => at !== null)
    return next.length ? { scheduled: next.length, scheduledNext: Math.min(...next) } : { scheduled: 0 }
  }

  public recover(): void {
    for (const task of this.book.all()) if (hasRunning(task)) this.book.put(withQuitRuns(task))
  }

  public loginChanged(engine: AgentEngine): void {
    this.holds.release(engine)
    this.book.refresh()
  }

  public engineHeld(engine: AgentEngine): RunWhy | undefined {
    return this.holds.heldFor(engine)
  }

  private async fireAll(mode: FireMode): Promise<boolean> {
    let launches = 0
    for (const { id } of this.book.all()) {
      if (launches >= MAX_LAUNCHES_PER_TICK) return false
      const task = this.book.get(id)
      if (task && (await this.fireIfDue(task, mode))) launches++
    }
    return true
  }

  private async fireIfDue(task: ScheduledTask, mode: FireMode): Promise<boolean> {
    if (isRepeat(task) && this.repeats.endIfExpired(task)) return false
    if (this.keptExpired(task)) return false
    const now = this.ctx.now()
    const slot = task.enabled ? missedSlot(task.when, scanFloor(task), now, task.enabledAt) : null
    if (slot === null) return false
    const fire: FireSlot = { scheduledFor: slot, reason: mode === 'catch-up' ? 'catch-up' : 'scheduled' }
    if (isRepeat(task)) return this.fireRepeat(task, fire, mode)
    return this.tasks.fireSlot(this.stamp(task, slot), fire)
  }

  private async fireRepeat(task: RepeatTask, fire: FireSlot, mode: FireMode): Promise<boolean> {
    const once = task.when.kind === 'once'
    const stamped = once ? task : this.stamp(task, fire.scheduledFor)
    if (mode === 'catch-up' && !once) return false
    return (await this.repeats.due(stamped, fire)) === 'fired'
  }

  private stamp<T extends ScheduledTask>(task: T, slot: number): T {
    const spent = task.when.kind === 'once' && !isRepeat(task)
    const stamped = { ...task, lastScheduledFor: slot, enabled: task.enabled && !spent }
    this.book.put(stamped)
    return stamped
  }

  private keptExpired(task: ScheduledTask): boolean {
    const expired = task.target.kind === 'kept-session' && task.expiresAt !== undefined && this.ctx.now() >= task.expiresAt
    if (expired) this.book.remove(task.id)
    return expired
  }

  private toView(task: ScheduledTask, now: number): ScheduleView {
    const held = task.engine && !isRepeat(task) ? this.holds.heldFor(task.engine) : undefined
    return toView(task, now, held)
  }

  private repeatsIn(sessionId: string): RepeatTask[] {
    return this.book
      .all()
      .filter(isRepeat)
      .filter((t) => t.target.sessionId === sessionId)
  }

  private inProjects(projectIds: string[]): ScheduledTask[] {
    const ids = new Set(projectIds)
    return this.book.all().filter((t) => ids.has(t.projectId))
  }
}
