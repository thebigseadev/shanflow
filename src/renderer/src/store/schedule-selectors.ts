// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ScheduleView, ScheduledRun, Session } from '@shared/protocol'

export type ScheduledMark = 'needs-you' | 'problem' | null

export interface RunRows {
  shown: Map<string, string>
  hidden: Set<string>
}

const repeatsIn = (sessionId: string) => (t: ScheduleView): boolean => t.target.kind === 'session' && t.target.sessionId === sessionId

export function repeatsOf(schedules: readonly ScheduleView[], sessionId: string): ScheduleView[] {
  return schedules.filter(repeatsIn(sessionId))
}

export const firstRepeatOf = (schedules: readonly ScheduleView[], sessionId: string): ScheduleView | undefined =>
  schedules.find(repeatsIn(sessionId))

export function taskOfRun(
  schedules: readonly ScheduleView[],
  session: Pick<Session, 'scheduledRun'> | undefined
): ScheduleView | undefined {
  const taskId = session?.scheduledRun?.taskId
  return taskId ? schedules.find((t) => t.id === taskId) : undefined
}

export function runRowSessionIds(schedules: readonly ScheduleView[], sessions: readonly Session[]): RunRows {
  const taskIds = new Set(schedules.map((t) => t.id))
  const newest = new Map<string, Session>()
  const hidden = new Set<string>()
  for (const s of sessions) {
    const link = s.scheduledRun
    if (!link || link.continued || s.archived || !taskIds.has(link.taskId)) continue
    const cur = newest.get(link.taskId)
    if (!cur || s.createdAt > cur.createdAt) newest.set(link.taskId, s)
    if (cur) hidden.add(s.createdAt > cur.createdAt ? cur.id : s.id)
  }
  return { shown: new Map([...newest].map(([taskId, s]) => [taskId, s.id])), hidden }
}

const lastFinished = (t: ScheduleView): ScheduledRun | undefined => t.runs.find((r) => r.outcome !== 'running')

export function taskHasProblem(t: ScheduleView): boolean {
  const run = lastFinished(t)
  if (t.target.kind === 'session') return t.when.kind === 'once' && run?.outcome === 'failed'
  if (run?.outcome === 'failed') return true
  return run?.outcome === 'not-started' && run.why?.kind !== 'usage-limit'
}

export const liveRunSession = (t: ScheduleView): string | undefined =>
  t.runs.find((r) => r.outcome === 'running')?.sessionId

export function scheduledMark(
  schedules: readonly ScheduleView[],
  waiting?: (sessionId: string) => boolean
): ScheduledMark {
  if (waiting && schedules.some((t) => t.running && waitsOn(t, waiting))) return 'needs-you'
  return schedules.some(taskHasProblem) ? 'problem' : null
}

function waitsOn(t: ScheduleView, waiting: (sessionId: string) => boolean): boolean {
  const sid = liveRunSession(t)
  return sid !== undefined && waiting(sid)
}
