// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { COLD_WRITE_NOTICE_TOKENS, coldWriteFloor } from '@shared/protocol'
import type { ColdWriteReason, ColdWriteRisk, LastBurn, Session } from '@shared/protocol'
import type { Forecast, SessionUsage, State } from '../../store/types'
import { sessionStatus } from '../../store/session-status'
import type { MessageKey } from '@shared/i18n'
import { getT } from '../../i18n'

export const BURN_THRESHOLD = COLD_WRITE_NOTICE_TOKENS

export const burnThresholdFor = coldWriteFloor

export function lastBurnOf(
  session: Pick<Session, 'lastBurn'> | undefined,
  usage: SessionUsage | undefined,
  model?: string
): LastBurn | null {
  const recorded = session?.lastBurn
  if (recorded) return recorded
  const cold = usage?.coldWrite ?? 0
  if (cold < burnThresholdFor(model)) return null
  return { tokens: cold, at: usage?.coldWriteAt }
}

export function fmtBurn(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M'
  if (n >= 10_000) return Math.round(n / 1000) + 'k'
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
  return String(n)
}

function fmtWhen(at: number): string {
  const d = new Date(at)
  const t = getT()
  const time = t.time(d, { hour: 'numeric', minute: '2-digit' })
  const today = new Date()
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  if (sameDay(d, today)) return t('chrome.burn.today', { time })
  const yesterday = new Date(today.getTime() - 86_400_000)
  if (sameDay(d, yesterday)) return t('chrome.burn.yesterday', { time })
  return t('chrome.burn.dateTime', { date: t.date(d, { month: 'short', day: 'numeric' }), time })
}

const REASON_LABEL: Record<ColdWriteReason | 'unpredicted', MessageKey> = {
  'model-changed': 'chrome.burn.modelChanged',
  'config-changed': 'chrome.burn.configChanged',
  'idle-expired': 'chrome.burn.cacheExpired',
  reopened: 'chrome.burn.cacheExpired',
  unpredicted: 'chrome.burn.cacheExpired'
}

export const WARM_TTL_MS = 3_600_000

export function deriveForecast(
  risk: ColdWriteRisk,
  contextTokens: number,
  lastActiveAt: number | undefined,
  now: number,
  model?: string
): Forecast | null {
  if (!risk.atRisk || !risk.reason) return null
  const tokens = risk.estTokens ?? (contextTokens > 0 ? contextTokens : 0)
  if (tokens < burnThresholdFor(model)) return null
  const idleMs = lastActiveAt != null ? now - lastActiveAt : null
  if (risk.reason === 'reopened' && idleMs != null && idleMs < WARM_TTL_MS) return null
  return { tokens, reason: risk.reason, lastReplyAt: risk.lastReplyAt }
}

export function coarseIdle(ms: number): string {
  const hr = 3_600_000
  const t = getT()
  if (ms < 2 * hr) return t('chrome.burn.overAnHour')
  if (ms < 48 * hr) return t('chrome.burn.hours', { n: Math.round(ms / hr) })
  return t('chrome.burn.fewDays')
}

export type ForecastFamily = 'away' | 'switch' | 'generic'

export function forecastFamily(reason: ColdWriteReason, idleMs: number | null): ForecastFamily {
  if (reason === 'model-changed') return 'switch'
  return reason === 'idle-expired' && idleMs != null ? 'away' : 'generic'
}

export function atRest(status: string): boolean {
  return status === 'idle' || status === 'stopped' || status === 'error'
}

type ForecastState = Pick<State, 'forecast' | 'forecastDismissed' | 'statuses' | 'presenceLit' | 'runMeta' | 'runPhase'>

export function forecastVisible(s: ForecastState, sessionId: string): boolean {
  return !!s.forecast[sessionId] && !s.forecastDismissed[sessionId] && atRest(sessionStatus(s, sessionId) ?? 'idle')
}

export function burnChipTitle(burn: LastBurn): string {
  const parts = [getT()('chrome.burn.tokensCold', { n: fmtBurn(burn.tokens) })]
  if (burn.at != null) parts.push(fmtWhen(burn.at))
  if (burn.reason) parts.push(getT()(REASON_LABEL[burn.reason]))
  return parts.join(' · ')
}
