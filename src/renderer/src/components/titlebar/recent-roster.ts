// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionStatus } from '@shared/protocol'
import { relTime } from '../../store/format'
import { needLabel, waitsOnYou } from '../lib/presence'
import { getT } from '../../i18n'

export interface RecentRow {
  id: string
  title: string
  status: SessionStatus
  unseen: boolean
  offline: boolean
  since: number
  ask: string | undefined
}

const rank = (r: RecentRow): number => (waitsOnYou(r.status) ? 0 : r.status === 'running' ? 1 : 2)

export function recentRows(rows: readonly RecentRow[]): RecentRow[] {
  return [...rows].sort((a, b) => rank(a) - rank(b) || b.since - a.since)
}

export function recentTip(r: RecentRow): string {
  const t = getT()
  if (r.status === 'running') return t('chrome.recent.running')
  if (r.status === 'error') return t('chrome.recent.needsFix')
  const need = needLabel(r.status, r.ask)
  if (need) return t('chrome.recent.waiting', { need })
  return r.unseen && !r.offline ? t('chrome.recent.finished') : t('chrome.recent.idle')
}

export function recentAge(since: number, now: number): string {
  const secs = Math.max(0, Math.floor((now - since) / 1000))
  return secs < 60 ? getT()('chrome.time.seconds', { n: secs }) : relTime(since, now)
}

type Opener = (on: string | null) => void
let opener: Opener | null = null
export const openRecent = (on: string | null): void => opener?.(on)
export const setRecentOpener = (fn: Opener | null): void => {
  opener = fn
}
