// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RunOutcome, ScheduledRun, ScheduledTask, ScheduleId } from '@shared/protocol'
import type { ScheduleNotifier, ScheduleStore } from '../ports'
import { withRun, withRunPatch, type RunEnd, type RunPatch } from './run-log'

const PROBLEMS: ReadonlySet<RunOutcome> = new Set(['failed', 'skipped', 'not-started'])

export class ScheduleBook {
  public constructor(
    private readonly store: ScheduleStore,
    private readonly notifier: ScheduleNotifier,
    private readonly changed: () => void
  ) {}

  public refresh(): void {
    this.changed()
  }

  public all(): ScheduledTask[] {
    return [...this.store.list()].sort((a, b) => a.createdAt - b.createdAt)
  }

  public get(id: ScheduleId): ScheduledTask | undefined {
    return this.store.get(id)
  }

  public put(task: ScheduledTask): void {
    this.store.put(task)
    this.changed()
  }

  public remove(id: ScheduleId): void {
    this.store.delete(id)
    this.changed()
  }

  public patchRun(id: ScheduleId, runId: string, patch: RunPatch): void {
    const task = this.get(id)
    if (task) this.put(withRunPatch(task, runId, patch))
  }

  public logRun(id: ScheduleId, run: ScheduledRun): void {
    const task = this.get(id)
    if (task) this.put(this.withStreak(withRun(task, run), run))
  }

  public settleRun(id: ScheduleId, runId: string, end: RunEnd): void {
    const task = this.get(id)
    const run = task?.runs.find((r) => r.id === runId)
    if (task && run) this.put(this.withStreak(withRunPatch(task, runId, end), { ...run, ...end }))
  }

  public runningIn(sessionId: string): string[] {
    const going = (r: ScheduledRun): boolean => r.outcome === 'running' && r.sessionId === sessionId
    return this.store.list().flatMap((t) => t.runs.filter(going).map((r) => r.id))
  }

  public settleRuns(runIds: readonly string[], end: RunEnd): void {
    if (!runIds.length) return
    for (const task of this.store.list())
      for (const run of task.runs) if (runIds.includes(run.id)) this.settleRun(task.id, run.id, end)
  }

  private withStreak(task: ScheduledTask, run: ScheduledRun): ScheduledTask {
    if (run.outcome === 'done') return { ...task, notifiedWhy: undefined }
    if (!PROBLEMS.has(run.outcome)) return task
    const kind = run.why?.kind ?? 'error'
    if (kind === task.notifiedWhy) return task
    this.notifier.runProblem(task, run)
    return { ...task, notifiedWhy: kind }
  }
}
