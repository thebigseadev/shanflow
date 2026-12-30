// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isWrapUp } from '@shared/tool-kind'
import { fmtDuration, fmtTokens } from '../../lib/format'
import { rosterRowKey } from '../../../tasks/roster-agents'
import { userTurnCount } from '../../../tasks/task-fold'
import { cardAsk } from '../../lib/presence'
import { isComputerCard } from '../gates/computer-copy'
import { sameScope } from '../../../store/tool-scope'
import { sessionStatus } from '../../../store/session-status'
import { compactRun } from '../../../store/run-phase'
import { latestPlanItem } from '../../../store/thread-reconcile'
import type { SessionTask, ThreadItem } from '../../../store'
import type { State } from '../../../store/types'
import type { BandState } from './Band'
import { getT } from '../../../i18n'
import { weekdayClock } from '../../schedules/when-words'

export function selectLiveBackground(
  tasks: Record<string, SessionTask> | undefined,
  turn: number
): [number, number, number] {
  if (!tasks) return [0, Infinity, 0]
  const all = Object.values(tasks)
  const rows = new Set<string>()
  const owned = new Set<string>()
  let earliest = Infinity
  for (const t of all) {
    if (!t.isBackgrounded) continue
    if (t.status !== 'running' && t.status !== 'paused') continue
    const row = rosterRowKey(t, all)
    rows.add(row)
    if (t.turnOrdinal === turn) owned.add(row)
    if (t.startedAt !== undefined && t.startedAt < earliest) earliest = t.startedAt
  }
  return [rows.size, earliest, owned.size]
}

const commandRun = (s: State, sid: string): boolean =>
  !!s.runPhase[sid]?.clearingContext || compactRun(s, sid)

export const planLineUp = (s: State, sid: string): boolean =>
  !commandRun(s, sid) && (!!s.runMeta[sid] || backgroundRuns(s, sid))

const backgroundRuns = (s: State, sid: string): boolean => selectLiveBackground(s.tasks[sid], 0)[0] > 0

export const shownPlanItem = (s: State, sid: string): ReturnType<typeof latestPlanItem> =>
  latestPlanItem(s.threads[sid] ?? [], backgroundRuns(s, sid))

const API_STALL_MS = 15_000
const BG_HANDOFF_GRACE_MS = 8_000

function apiStallFor(
  apiWait: { since: number } | undefined,
  now: number,
  retrying: boolean
): string | undefined {
  if (!apiWait || retrying || now - apiWait.since < API_STALL_MS) return undefined
  return fmtDuration(Math.floor((now - apiWait.since) / 1000))
}

export interface HeldStatement {
  what: string
  why: string
}

export function pendingGateWhy(items: readonly ThreadItem[] | undefined): string | undefined {
  const gate = items?.find((it) => it.role === 'permission' && it.status === 'pending')
  if (gate?.role !== 'permission') return cardAsk(items)
  const t = getT()
  if (gate.request.kind === 'plan') return t('thread.band.why.plan')
  if (isComputerCard(gate.request)) return t('thread.band.why.computer')
  const command = gate.request.detail.split('\n')[0]?.trim()
  return command ? t('thread.band.why.permissionFor', { command }) : undefined
}

export function printingResult(items: readonly ThreadItem[] | undefined): boolean {
  const last = items?.[items.length - 1]
  if (!items || last?.role !== 'assistant' || last.parentId) return false
  for (let i = items.length - 2; i >= 0; i--) {
    const it = items[i]!
    if (it.role === 'action') return isWrapUp(it.card.tool)
    if (it.role === 'user' || it.role === 'wake') return false
  }
  return false
}

export interface BandInputs {
  startedAt: number | undefined
  tokens: number
  hidden: boolean
  compacting: boolean
  retrying: { attempt: number; max: number; resetsAt?: number } | undefined
  apiWait: { since: number } | undefined
  status: State['statuses'][string] | undefined
  openingBeat: boolean
  thinkingLive: boolean
  result: boolean
  awaitingWhy: string | undefined
  liveCount: number
  anchor: number
  ownedCount: number
  handoff: { at: number; secs: number } | undefined
  tasksHeld: boolean
}

export function selectBandInputs(s: State, sid: string): BandInputs {
  const items = s.threads[sid]
  const last = items?.[items.length - 1]
  const [liveCount, anchor, ownedCount] = selectLiveBackground(s.tasks[sid], userTurnCount(items))
  const phase = s.runPhase[sid]
  const status = sessionStatus(s, sid)
  const meta = s.runMeta[sid]
  return {
    startedAt: meta?.startedAt,
    tokens: meta?.tokens && meta.tokens > 0 ? meta.tokens : Math.round((meta?.outChars ?? 0) / 4),
    hidden: commandRun(s, sid),
    compacting: !!phase?.compacting || compactRun(s, sid),
    retrying: phase?.retrying,
    apiWait: phase?.apiWait,
    status,
    openingBeat: !last || last.role === 'user' || last.role === 'wake',
    thinkingLive: last?.role === 'thinking' && !!last.streaming,
    result: printingResult(items),
    awaitingWhy: status === 'awaiting-permission' ? pendingGateWhy(items) : undefined,
    liveCount,
    anchor,
    ownedCount,
    handoff: s.bgHandoffs[sid],
    tasksHeld: s.toolWindows.some((w) => w.tool === 'tasks' && sameScope(w.scope, { kind: 'session', sessionId: sid }))
  }
}

export interface BandView {
  state: BandState
  word: string | null
  held?: HeldStatement | undefined
  meta?: string | undefined
  quiet?: boolean | undefined
  live: boolean
  bg?: { count: number; dot: boolean } | undefined
}

const isAwaiting = (i: BandInputs): boolean => i.status === 'awaiting-permission' || i.status === 'awaiting-input'

export const bandTicks = (i: BandInputs): boolean => (i.startedAt !== undefined || i.liveCount > 0 || !!i.handoff) && !isAwaiting(i)

function liveWord(i: BandInputs, stalledFor: string | undefined, bgWait: boolean): string | null {
  if (isAwaiting(i)) return null
  const t = getT()
  if (i.retrying?.resetsAt !== undefined) return t('thread.band.limitWait', { when: weekdayClock(i.retrying.resetsAt) })
  if (i.retrying) return t('thread.band.retrying', { attempt: String(i.retrying.attempt), max: String(i.retrying.max) })
  if (stalledFor) return t('thread.band.apiStall', { dur: stalledFor })
  if (!bgWait) return null
  return t('thread.band.bgWait', { count: i.ownedCount })
}

function liveHeld(i: BandInputs): HeldStatement | undefined {
  if (!isAwaiting(i)) return undefined
  const t = getT()
  const what = t('thread.band.waitingOnYou')
  if (i.status !== 'awaiting-permission') return { what, why: t('thread.band.why.question') }
  return { what, why: i.awaitingWhy ?? t('thread.band.why.permission') }
}

function liveState(i: BandInputs, bgWait: boolean): BandState {
  if (isAwaiting(i)) return 'awaiting'
  if (bgWait) return 'bgwait'
  if (i.openingBeat || i.thinkingLive) return 'thinking'
  return i.result ? 'result' : 'working'
}

function liveBand(i: BandInputs, startedAt: number, now: number): BandView {
  const stalledFor = apiStallFor(i.apiWait, now, !!i.retrying)
  const blocked = isAwaiting(i) || !!i.retrying || !!stalledFor
  const bgWait = !blocked && i.openingBeat && i.ownedCount > 0
  const elapsed = fmtDuration(Math.max(0, Math.floor((now - startedAt) / 1000)))
  return {
    state: liveState(i, bgWait),
    word: liveWord(i, stalledFor, bgWait),
    held: liveHeld(i),
    meta:
      bgWait || i.tokens <= 0
        ? elapsed
        : `${getT()('thread.thinking.tokens', { count: i.tokens, tokens: fmtTokens(i.tokens) })} · ${elapsed}`,
    live: true,
    bg: i.liveCount > 0 || i.tasksHeld ? { count: i.liveCount, dot: true } : undefined
  }
}

function backgroundBand(i: BandInputs, now: number): BandView | null {
  if (i.liveCount === 0) return null
  const startedAt = i.anchor === Infinity ? now : i.anchor
  const meta = fmtDuration(Math.max(0, Math.floor((now - startedAt) / 1000)))
  return { state: 'bgwait', word: null, meta, live: false, bg: { count: i.liveCount, dot: true } }
}

function idleBand(i: BandInputs, now: number): BandView | null {
  if (isAwaiting(i)) return { state: 'awaiting', word: null, held: liveHeld(i), live: false }
  const background = backgroundBand(i, now)
  if (background) return background
  if (i.handoff && now - i.handoff.at < BG_HANDOFF_GRACE_MS)
    return { state: 'bgwait', word: null, meta: fmtDuration(i.handoff.secs), live: false }
  return i.tasksHeld ? { state: 'bgwait', word: null, quiet: true, live: false, bg: { count: 0, dot: false } } : null
}

export function deriveBand(i: BandInputs, now: number, held: BandView | null = null): BandView | null {
  if (i.hidden) return backgroundBand(i, now)
  if (i.startedAt !== undefined) return liveBand(i, i.startedAt, now)
  return held ? { ...held, state: 'result', live: false } : idleBand(i, now)
}
