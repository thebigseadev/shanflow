// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEngine,
  EngineLimits,
  EngineLimitWindow,
  PlanUsage,
  PlanUsageBucket,
  PlanUsageSample
} from '@shared/protocol'
import type { MessageKey } from '@shared/i18n'
import { FIVE_HOUR_WINDOW, WEEKLY_WINDOW, planWindows, type PlanWindow } from '@shared/plan-windows'
import { getT } from '../../i18n'
import { windowPoints } from './WeekCurve'

export interface PlanLimit {
  name: string
  used: number
  resetsAt?: string | undefined
  windowMins?: number | undefined
}

export interface EnginePlan {
  engine: AgentEngine
  weekly: PlanLimit | null
  subs: PlanLimit[]
}

export type PlanSeverity = '' | 'warn' | 'crit'

const WARN_PCT = 80
const REACHED_PCT = 100
const WEEK_MINS = 10080
const DAY_MINS = 1440
const FIVE_HOUR_MINS = 300
const SEVERITY_RANK: Record<PlanSeverity, number> = { crit: 2, warn: 1, '': 0 }
const LIMIT_NAMES: Readonly<Record<string, MessageKey>> = { '5-hour limit': 'schedules.insights.plan.fiveHour', 'Weekly limit': 'schedules.insights.plan.weekly' }
const GROUP_SEP = ' · '

export function severity(used: number): PlanSeverity {
  return used >= REACHED_PCT ? 'crit' : used >= WARN_PCT ? 'warn' : ''
}

export function fmtResetAt(resetsAt: string): string {
  const t = getT()
  const d = new Date(resetsAt)
  return t('schedules.when.dayClock', { day: t.date(d, { weekday: 'short' }), time: t.time(d, { hour: '2-digit', minute: '2-digit', hour12: false }) })
}

export function fmtLimitReset(resetsAt: string, windowMins: number | undefined): string {
  if (windowMins === undefined || windowMins >= DAY_MINS) return fmtResetAt(resetsAt)
  return getT().time(new Date(resetsAt), { hour: 'numeric', minute: '2-digit' })
}

const limitOf = (name: string, w: PlanWindow, windowMins?: number): PlanLimit => ({
  name,
  used: w.bucket.utilization,
  resetsAt: w.bucket.resetsAt,
  ...(windowMins !== undefined && { windowMins })
})

export function claudePlan(plan: PlanUsage): EnginePlan {
  const t = getT()
  const windows = planWindows(plan)
  const weekly = windows.find((w) => w.windowId === WEEKLY_WINDOW)
  const fiveHour = windows.find((w) => w.windowId === FIVE_HOUR_WINDOW)
  const perModel = windows.flatMap((w) =>
    w.modelLabel === undefined ? [] : [limitOf(t('schedules.insights.plan.weeklyModel', { model: w.modelLabel }), w)]
  )
  return {
    engine: 'claude',
    weekly: weekly ? limitOf(t('schedules.insights.plan.weekly'), weekly) : null,
    subs: fiveHour ? [...perModel, limitOf(t('schedules.insights.plan.fiveHour'), fiveHour, FIVE_HOUR_MINS)] : perModel
  }
}

const limitName = (label: string): string => {
  const parts = label.split(GROUP_SEP)
  const key = LIMIT_NAMES[parts.pop()!]
  return key ? [...parts, getT()(key)].join(GROUP_SEP) : label
}

const fromWindow = (w: EngineLimitWindow): PlanLimit => ({
  name: limitName(w.label),
  used: w.usedPercent,
  resetsAt: w.resetsAt,
  windowMins: w.windowMins
})

export function limitsPlan(limits: EngineLimits | null | undefined, nowMs: number): EnginePlan | null {
  const live = (limits?.windows ?? []).filter((w) => w.resetsAt === undefined || Date.parse(w.resetsAt) > nowMs)
  if (!limits || live.length === 0) return null
  const weekly = live.find((w) => w.windowMins === WEEK_MINS)
  return {
    engine: limits.engine,
    weekly: weekly ? fromWindow(weekly) : null,
    subs: live.filter((w) => w !== weekly).map(fromWindow)
  }
}

export function tightestLimit(plan: EnginePlan): PlanLimit | undefined {
  const all = plan.weekly ? [plan.weekly, ...plan.subs] : plan.subs
  return all.reduce<PlanLimit | undefined>((top, l) => (!top || l.used > top.used ? l : top), undefined)
}

export function byPressure(plans: readonly EnginePlan[]): { plan: EnginePlan; limit: PlanLimit }[] {
  return plans
    .flatMap((plan) => {
      const limit = tightestLimit(plan)
      return limit ? [{ plan, limit }] : []
    })
    .sort(
      (a, b) =>
        SEVERITY_RANK[severity(b.limit.used)] - SEVERITY_RANK[severity(a.limit.used)] || b.limit.used - a.limit.used
    )
}

export function weeklyBucket(weekly: PlanLimit | null): PlanUsageBucket | null {
  return weekly?.resetsAt === undefined ? null : { utilization: weekly.used, resetsAt: weekly.resetsAt }
}

export function hasCurve(weekly: PlanUsageBucket | null, history: PlanUsageSample[], nowMs: number): boolean {
  return !!weekly && windowPoints(weekly, history, nowMs).length >= 2
}
