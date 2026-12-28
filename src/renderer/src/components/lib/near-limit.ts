// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, NearLimitSessionRow, NearLimitWarning, QueueItemView, Session, SessionStatus } from '@shared/protocol'
import { nearLimitLine } from '@shared/near-limit'
import { sessionEngine } from '@shared/codex'
import type { SessionTask, ThreadItem } from '../../store/types'
import { taskKind } from '../../tasks/task-kind'
import { isJustNow, relTime } from '../../store/format'
import { getT } from '../../i18n'
import { liveBackgroundTaskIds } from './presence'

const RECENT_READING_MS = 2 * 60_000

export function nearLimitStale(w: NearLimitWarning, now: number): boolean {
  return w.readAt === undefined || now - w.readAt > RECENT_READING_MS
}

export function nearLimitAgeTip(w: NearLimitWarning, now: number): string {
  return w.readAt === undefined ? getT()('chrome.nl.ageUnknown') : getT()('chrome.nl.readAgo', { ago: relTime(w.readAt, now) })
}

export function nearLimitLive(w: NearLimitWarning, now: number): boolean {
  return !w.resetsAt || Date.parse(w.resetsAt) > now
}


export function nearLimitArrival(ws: readonly NearLimitWarning[], running: number, now: number, engine?: string): string {
  const t = getT()
  const lines = ws.map((w) => nearLimitLine(t, w, now, engine))
  return running
    ? t('chrome.nl.arrivalRunning', { lines: lines.join(' '), count: running })
    : t('chrome.nl.arrival', { lines: lines.join(' ') })
}

export function spendsNearLimit(sessions: readonly Session[], sessionId: string, engine?: AgentEngine): boolean {
  const session = sessions.find((x) => x.id === sessionId)
  return session === undefined || engine === undefined || sessionEngine(session) === engine
}

export interface NearLimitLiveState {
  statuses: Record<string, SessionStatus>
  queueView: Record<string, { items: QueueItemView[]; paused: boolean }>
}

interface BackgroundWork {
  tasks: Record<string, Record<string, SessionTask>>
  threads: Record<string, ThreadItem[]>
}

const isMonitor = (task: SessionTask, items: readonly ThreadItem[]): boolean =>
  items.some((it) => it.role === 'action' && it.card.id === task.toolUseId && taskKind(task, it.card.tool) === 'monitor')

const outlivesStop = (task: SessionTask, items: readonly ThreadItem[] = []): boolean =>
  taskKind(task) === 'command' && !isMonitor(task, items)

export function tasksStopEnds({ tasks, threads }: BackgroundWork): Record<string, number> {
  return Object.fromEntries(
    Object.entries(tasks).map(([id, own]) => [id, liveBackgroundTaskIds(own).filter((t) => !outlivesStop(own[t]!, threads[id])).length])
  )
}

export interface NearLimitRow {
  sessionId: string
  turn: boolean
  waiting: boolean
  tasks: number
  live: boolean
  queued: number
  held: number
  cold: boolean
  tokens?: number
}

export interface NearLimitListing extends NearLimitRow {
  actions: NearLimitSessionRow['actions']
  listWhenIdle: boolean
}

export function nearLimitListed(row: NearLimitListing, stoppedHere: boolean): boolean {
  return row.listWhenIdle || row.live || row.queued > 0 || row.held > 0 || stoppedHere
}

const LIVE_TURN: ReadonlySet<SessionStatus> = new Set(['running', 'awaiting-input', 'awaiting-permission'])
const WAITING: ReadonlySet<SessionStatus> = new Set(['awaiting-input', 'awaiting-permission'])

export function nearLimitRow(r: NearLimitSessionRow, s: NearLimitLiveState, tasks: number): NearLimitRow {
  const status = s.statuses[r.sessionId]
  const turn = status === undefined ? r.state === 'running' : LIVE_TURN.has(status)
  const queue = s.queueView[r.sessionId]
  return {
    sessionId: r.sessionId,
    turn,
    waiting: status !== undefined && WAITING.has(status),
    tasks,
    live: turn || tasks > 0,
    queued: queue && !queue.paused ? queue.items.length : 0,
    held: queue?.paused ? queue.items.length : 0,
    cold: r.state === 'cold',
    ...(r.tokens !== undefined ? { tokens: r.tokens } : {})
  }
}

export function nearLimitRunningCount(
  s: Pick<NearLimitLiveState, 'statuses'> & BackgroundWork & { sessions: readonly Session[] },
  engine?: AgentEngine
): number {
  const ids = Object.keys(s.statuses).filter((id) => LIVE_TURN.has(s.statuses[id]!))
  const tasks = tasksStopEnds(s)
  const busy = Object.keys(tasks).filter((id) => tasks[id]! > 0)
  return new Set([...ids, ...busy].filter((id) => spendsNearLimit(s.sessions, id, engine))).size
}

const rank = (r: NearLimitRow): number => (r.live ? 0 : r.cold ? 2 : 1)

export function nearLimitOrder(prev: readonly string[], rows: readonly NearLimitRow[]): string[] {
  const ids = new Set(rows.map((r) => r.sessionId))
  const joined = rows
    .filter((r) => !prev.includes(r.sessionId))
    .sort((a, b) => rank(a) - rank(b) || (b.tokens ?? 0) - (a.tokens ?? 0))
  return [...prev.filter((id) => ids.has(id)), ...joined.map((r) => r.sessionId)]
}

export function nearLimitSessionState(r: NearLimitListing, idleSince: number, now: number): string {
  const t = getT()
  if (r.waiting) return t('chrome.workspace.waitingTip')
  if (r.turn) {
    if (r.tasks) return t('chrome.nl.runningTasks', { count: r.tasks })
    return r.queued ? t('chrome.nl.runningQueued', { n: r.queued }) : t('chrome.recent.running')
  }
  if (r.tasks) return t('chrome.nl.backgroundTasks', { count: r.tasks })
  const idle = isJustNow(idleSince, now) ? t('chrome.recent.idle') : t('chrome.nl.idleFor', { idle: relTime(idleSince, now) })
  return r.listWhenIdle ? t(r.cold ? 'chrome.nl.idleCold' : 'chrome.nl.idleWarm', { idle }) : idle
}

export function nearLimitStopTip(r: NearLimitRow): string {
  const t = getT()
  const ends = [r.turn && t('chrome.nl.turn'), r.tasks && t('chrome.nl.tasks', { count: r.tasks })].filter(Boolean).join(', ')
  return r.queued ? t('chrome.nl.endsHolds', { ends, n: r.queued }) : t('chrome.nl.ends', { ends })
}

export function nearLimitStopped(held: number): { words: string; tip: string } {
  const t = getT()
  if (!held) return { words: t('chrome.nest.stopped'), tip: '' }
  return { words: t('chrome.nl.stoppedQueued', { n: held }), tip: t('chrome.nl.promptsHeld', { count: held }) }
}
