// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { getT } from '../../i18n'
import type { EngineLimits, EngineLimitWindow, PlanUsage } from '@shared/protocol'
import { FIVE_HOUR_WINDOW, planWindows } from '@shared/plan-windows'
import { relTime } from '../lib/rel-time'

type Span = keyof typeof FULL_NAME

export interface LimitRow {
  label: string
  fullName: string
  pct: number
  reset?: string | undefined
  hot: boolean
  span?: Span | undefined
  group?: string | undefined
}

const SPAN_BY_MINS: Readonly<Record<number, Span>> = { 300: 'fiveHour', 10_080: 'weekly' }
const SPANS = ['fiveHour', 'weekly'] as const
const FULL_NAME = { fiveHour: 'chrome.limits.fiveHour', weekly: 'chrome.limits.weekly' } as const
const SHORT_NAME = { fiveHour: 'chrome.limits.fiveHourShort', weekly: 'chrome.limits.weeklyShort' } as const
const GROUP_SEP = ' · '
const WARN_PCT = 80
const MS_PER_MIN = 60_000
const MINS_PER_HOUR = 60
const MINS_PER_DAY = 1440
const STALE_MS = 10 * 60_000

const resetMs = (w: EngineLimitWindow): number =>
  w.resetsAt === undefined ? Number.POSITIVE_INFINITY : Date.parse(w.resetsAt)

const isLive = (w: EngineLimitWindow, nowMs: number): boolean => resetMs(w) > nowMs

export function resetShort(iso: string, nowMs: number): string {
  const ms = Date.parse(iso) - nowMs
  if (!Number.isFinite(ms) || ms <= 0) return 'now'
  const mins = Math.max(1, Math.round(ms / MS_PER_MIN))
  const t = getT()
  if (mins >= MINS_PER_DAY) return t('chrome.time.days', { n: Math.round(mins / MINS_PER_DAY) })
  if (mins >= MINS_PER_HOUR) return t('chrome.time.hours', { n: Math.round(mins / MINS_PER_HOUR) })
  return t('chrome.time.minutes', { n: mins })
}

const inGroup = (group: string | undefined, name: string): string => (group ? group + GROUP_SEP + name : name)

const spanNames = (span: Span): Pick<LimitRow, 'label' | 'fullName' | 'span'> => ({
  label: getT()(SHORT_NAME[span]),
  fullName: getT()(FULL_NAME[span]),
  span
})

function namesOf(w: EngineLimitWindow): Pick<LimitRow, 'label' | 'fullName' | 'span' | 'group'> {
  const parts = w.label.split(GROUP_SEP)
  const ownName = parts.pop()!
  const group = parts.join(GROUP_SEP) || undefined
  const span = w.windowMins === undefined ? undefined : SPAN_BY_MINS[w.windowMins]
  return { ...(span ? spanNames(span) : { label: ownName.replace(/ limit$/, ''), fullName: ownName }), group }
}

export function limitRows(limits: EngineLimits | null | undefined, nowMs: number): LimitRow[] {
  return (limits?.windows ?? [])
    .filter((w) => isLive(w, nowMs))
    .map((w) => {
      const pct = Math.min(100, Math.max(0, Math.round(w.usedPercent)))
      const reset = w.resetsAt === undefined ? undefined : resetShort(w.resetsAt, nowMs)
      return { ...namesOf(w), pct, ...(reset !== undefined && { reset }), hot: pct >= WARN_PCT }
    })
}

export function planRows(plan: PlanUsage, nowMs: number): LimitRow[] {
  const t = getT()
  return planWindows(plan).map((w) => {
    const pct = Math.min(100, Math.round(w.bucket.utilization))
    const meter = { pct, reset: resetShort(w.bucket.resetsAt, nowMs), hot: pct >= WARN_PCT }
    if (w.modelLabel !== undefined) {
      const model = { model: w.modelLabel }
      return { ...meter, label: t('chrome.limits.weeklyModel', model), fullName: t('chrome.limits.weeklyFor', model) }
    }
    return { ...meter, ...spanNames(w.windowId === FIVE_HOUR_WINDOW ? 'fiveHour' : 'weekly') }
  })
}

export function reachedNote(limits: EngineLimits | null | undefined, nowMs: number): string[] | undefined {
  if (!limits?.reached) return undefined
  const resting = limits.windows.reduce<EngineLimitWindow | undefined>(
    (top, w) =>
      !top || w.usedPercent > top.usedPercent || (w.usedPercent === top.usedPercent && resetMs(w) > resetMs(top))
        ? w
        : top,
    undefined
  )
  if (!resting || !isLive(resting, nowMs)) return undefined
  const reached = getT()('chrome.limits.reached')
  if (resting.resetsAt === undefined) return [reached]
  return [reached, getT()('chrome.limits.resets', { reset: resetShort(resting.resetsAt, nowMs) })]
}

export const rowTitle = (r: LimitRow): string => inGroup(r.group, r.fullName)

export function tightest(rows: readonly LimitRow[]): LimitRow {
  return rows.reduce((top, r) => (r.pct > top.pct ? r : top))
}

function groupPair(rows: readonly LimitRow[], group: string | undefined): LimitRow[] | undefined {
  const [fiveHour, weekly] = SPANS.map((span) => rows.find((r) => r.span === span && r.group === group))
  return fiveHour && weekly ? [fiveHour, weekly] : undefined
}

export function lineMeters(rows: readonly LimitRow[]): LimitRow[] {
  const first = rows[0]!
  return groupPair(rows, tightest(rows).group) ?? groupPair(rows, first.group) ?? [first]
}

export const resetText = (reset: string): string => (reset === 'now' ? getT()('chrome.limits.now') : reset)

function usedAndReset({ fullName, pct, reset }: LimitRow): string {
  const used = `${fullName} ${pct}%`
  if (reset === undefined) return used
  return `${used}, ${reset === 'now' ? getT()('chrome.limits.resetting') : getT()('chrome.limits.resetsIn', { reset })}`
}

export const lineTitle = (meters: LimitRow[]): string =>
  meters.length === 1 ? rowTitle(meters[0]!) : inGroup(meters[0]!.group, meters.map(usedAndReset).join(' · '))

const seat = (r: LimitRow): number => (r.span ? SPANS.indexOf(r.span) : SPANS.length)

export function byGroup(rows: readonly LimitRow[]): LimitRow[][] {
  const groups = [...new Set(rows.map((r) => r.group))]
  return groups.map((group) => rows.filter((r) => r.group === group).sort((a, b) => seat(a) - seat(b)))
}

export const allUsed = (rows: readonly LimitRow[]): string =>
  byGroup(rows)
    .map((own) => inGroup(own[0]!.group, own.map((r) => `${r.fullName} ${r.pct}%`).join(' · ')))
    .join(' · ')

export function nextResetAt(limits: EngineLimits | null | undefined, nowMs: number): number | undefined {
  const upcoming = (limits?.windows ?? []).map(resetMs).filter((ms) => ms > nowMs && Number.isFinite(ms))
  return upcoming.length > 0 ? Math.min(...upcoming) : undefined
}

export function readingAge(readAt: number | undefined, nowMs: number): string | undefined {
  if (readAt === undefined || nowMs - readAt <= STALE_MS) return undefined
  return getT()('chrome.limits.asOf', { time: relTime(readAt, nowMs) })
}
