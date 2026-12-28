// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, EngineAuth, ExternalEngine, NearLimitWarning } from './protocol'
import type { MessageKey, Translator } from './i18n'
import { enginesMixed } from './codex'

type Parts = [before: string, pct: string, after: string]

const ACCOUNT_WINDOWS: Readonly<Record<string, MessageKey>> = {
  five_hour: 'chrome.nl.limit.fiveHour',
  seven_day: 'chrome.nl.limit.weekly'
}
const LABELED_WINDOWS: Readonly<Record<string, MessageKey>> = {
  '5-hour limit': 'chrome.nl.limit.fiveHour',
  'Weekly limit': 'chrome.nl.limit.weekly',
  Limit: 'chrome.nl.limit.plan'
}
const GROUP_SEP = ' · '
const COUNT_SLOT = '\uE000'

function labeledWindow(t: Translator, label: string): string {
  const parts = label.split(GROUP_SEP)
  const own = parts.pop()!
  const key = LABELED_WINDOWS[own]
  const name = own.replace(/ limit$/i, '').replace(/^Daily$/, 'daily')
  const limit = key ? t.t(key) : t.t('chrome.nl.limit.other', { name })
  return parts.length > 0 ? t.t('chrome.nl.limit.ofGroup', { group: parts.join(GROUP_SEP), limit }) : limit
}

function windowLimit(t: Translator, w: NearLimitWarning): string {
  if (w.label !== undefined) return labeledWindow(t, w.label)
  if (w.modelLabel !== undefined) return t.t('chrome.nl.limit.weeklyModel', { model: w.modelLabel })
  return t.t(ACCOUNT_WINDOWS[w.windowId] ?? 'chrome.nl.limit.plan')
}

export function nearLimitUsedUp(w: NearLimitWarning): boolean {
  return w.used >= 100
}

function limitName(t: Translator, w: NearLimitWarning, engine?: string): string {
  const limit = windowLimit(t, w)
  return engine ? t.t('chrome.nl.limit.onEngine', { engine, limit }) : limit
}

const capitalized = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`

function around(sentence: string, count: string): Parts {
  const [before, after] = capitalized(sentence).split(COUNT_SLOT) as [string, string]
  return [before, count, after]
}

function leftFact(t: Translator, w: NearLimitWarning, limit: string): Parts {
  const pct = 100 - w.used < 1 ? t.t('chrome.nl.underOne') : `${100 - Math.round(w.used)}%`
  return around(t.t('chrome.nl.left', { pct: COUNT_SLOT, limit }), pct)
}

export function nearLimitFact(t: Translator, w: NearLimitWarning, engine?: string): Parts {
  const limit = limitName(t, w, engine)
  if (!nearLimitUsedUp(w)) return leftFact(t, w, limit)
  return around(t.t('chrome.nl.isUsedUp', { limit, usedUp: COUNT_SLOT }), t.t('chrome.nl.usedUp'))
}

export function nearLimitSheetFact(t: Translator, w: NearLimitWarning, engine?: string): Parts {
  const limit = limitName(t, w, engine)
  if (!nearLimitUsedUp(w)) return leftFact(t, w, limit)
  return around(t.t('chrome.nl.limitUsedUp', { limit, usedUp: COUNT_SLOT }), t.t('chrome.nl.usedUp'))
}

const bills = (w: NearLimitWarning): boolean => w.pastLimit === 'billing' && w.modelLabel === undefined

function resetAt(t: Translator, resetsAt: string, now: number): { when: string; today: boolean } | undefined {
  if (!resetsAt) return undefined
  const at = new Date(resetsAt)
  const time = t.time(at, { hour: 'numeric', minute: '2-digit' })
  const today = at.toDateString() === new Date(now).toDateString()
  return { today, when: today ? time : t.t('chrome.nl.dayTime', { day: t.date(at, { weekday: 'short' }), time }) }
}

export function nearLimitSheetThen(t: Translator, w: NearLimitWarning, now: number): string {
  const reset = resetAt(t, w.resetsAt, now)
  const billing = bills(w) && t.t(nearLimitUsedUp(w) ? 'chrome.nl.billingNow' : 'chrome.nl.billedAfter')
  return [billing, reset && t.t('chrome.nl.resets', { when: reset.when })]
    .filter(Boolean)
    .map((s) => `· ${s}`)
    .join(' ')
}

export function nearLimitThen(t: Translator, w: NearLimitWarning, now: number): string {
  const reset = resetAt(t, w.resetsAt, now)
  const billing = bills(w) && t.t(nearLimitUsedUp(w) ? 'chrome.nl.billingStarted' : 'chrome.nl.billingStarts')
  const resets = reset && t.t(reset.today ? 'chrome.nl.resetsToday' : 'chrome.nl.resetsLater', { when: reset.when })
  return [billing, resets].filter(Boolean).join(' ')
}

export function nearLimitTitle(t: Translator, ws: readonly NearLimitWarning[]): string {
  return t.t(ws.some((w) => nearLimitUsedUp(w) && w.modelLabel === undefined) ? 'chrome.nl.reached' : 'chrome.nl.near')
}

export function nearLimitLine(t: Translator, w: NearLimitWarning, now: number, engine?: string): string {
  return [`${nearLimitFact(t, w, engine).join('')}.`, nearLimitThen(t, w, now)].filter(Boolean).join(' ')
}

export function nearLimitKeepTip(t: Translator, ws: readonly NearLimitWarning[]): string {
  return ws.length === 1 ? t.t('chrome.nl.hideUntil', { limit: windowLimit(t, ws[0]!) }) : t.t('chrome.nl.hideUntilAll')
}

function noticeTitle(t: Translator, w: NearLimitWarning, engine?: string): string {
  if (nearLimitUsedUp(w)) return nearLimitSheetFact(t, w, engine).join('')
  return capitalized(t.t('chrome.nl.almostUsed', { limit: limitName(t, w, engine) }))
}

export function nearLimitNotice(
  t: Translator,
  ws: readonly NearLimitWarning[],
  now: number,
  engine?: string
): { title: string; body: string } {
  const title = ws.length === 1 ? noticeTitle(t, ws[0]!, engine) : nearLimitTitle(t, ws)
  return { title, body: ws.map((w) => nearLimitLine(t, w, now, engine)).join('\n') }
}

export function namedNearLimitEngine(
  engine: AgentEngine,
  auth: Partial<Record<ExternalEngine, Pick<EngineAuth, 'state'>>>
): AgentEngine | undefined {
  return engine !== 'claude' || enginesMixed(auth) ? engine : undefined
}
