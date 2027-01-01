// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ScheduledTask, ScheduleId } from '@shared/protocol'
import type { SavedRows } from '../ports/saved-rows'
import type { ScheduleStore } from '../ports/schedule-store'

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isWhen(when: unknown): boolean {
  if (!isObject(when)) return false
  if (when.kind === 'cron') return typeof when.expr === 'string'
  if (when.kind === 'biweekly') return typeof when.expr === 'string' && typeof when.from === 'number'
  if (when.kind === 'every') return typeof when.minutes === 'number'
  return when.kind === 'once' && typeof when.at === 'number'
}

function isTarget(target: unknown): boolean {
  if (!isObject(target)) return false
  if (target.kind === 'new-session' || target.kind === 'kept-session') return true
  return target.kind === 'session' && typeof target.sessionId === 'string'
}

function isTask(value: unknown): value is ScheduledTask {
  if (!isObject(value)) return false
  const { id, projectId, prompt, when, target } = value
  const ids = typeof id === 'string' && typeof projectId === 'string'
  return ids && typeof prompt === 'string' && isWhen(when) && isTarget(target)
}

export class SavedSchedules implements ScheduleStore {
  private tasks: ScheduledTask[]

  public constructor(private readonly rows: SavedRows<ScheduledTask>) {
    this.tasks = rows
      .all()
      .filter(isTask)
      .map((task) => ({ ...task, runs: Array.isArray(task.runs) ? task.runs : [] }))
  }

  public list(): ScheduledTask[] {
    return [...this.tasks]
  }

  public get(id: ScheduleId): ScheduledTask | undefined {
    return this.tasks.find((t) => t.id === id)
  }

  public put(task: ScheduledTask): void {
    const i = this.tasks.findIndex((t) => t.id === task.id)
    if (i >= 0) this.tasks[i] = task
    else this.tasks.push(task)
    this.rows.put(task.id, task)
  }

  public delete(id: ScheduleId): void {
    this.tasks = this.tasks.filter((t) => t.id !== id)
    this.rows.delete(id)
  }
}
