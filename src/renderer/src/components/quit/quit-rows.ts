// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, NearLimitSessionRow, Session } from '@shared/protocol'
import { sessionEngine } from '@shared/codex'
import { nearLimitOrder, nearLimitRow, nearLimitStopTip, type NearLimitListing, type NearLimitLiveState, type NearLimitRow } from '../lib/near-limit'
import { liveBackgroundTasks } from '../lib/presence'
import type { State } from '../../store/types'

export interface QuitRow extends NearLimitListing {
  engine: AgentEngine
  compactable: boolean
}

type QuitLiveState = NearLimitLiveState & Pick<State, 'tasks'>

const liveRow = (r: NearLimitSessionRow, s: QuitLiveState): NearLimitRow => nearLimitRow(r, s, liveBackgroundTasks(s.tasks[r.sessionId]))

export function quitRoster(roster: readonly NearLimitSessionRow[], sessions: readonly Session[], s: QuitLiveState): NearLimitSessionRow[] {
  const known = new Set(roster.map((r) => r.sessionId))
  const others = sessions
    .filter((x) => !known.has(x.id))
    .map((x): NearLimitSessionRow => ({ sessionId: x.id, state: 'warm', engine: sessionEngine(x), actions: ['stop'], listWhenIdle: false }))
  return [...roster, ...others.filter((r) => liveRow(r, s).live)]
}

export function quitRow(r: NearLimitSessionRow, s: QuitLiveState): QuitRow {
  const row = liveRow(r, s)
  const compactable = r.engine === 'claude' && r.large === true && !row.waiting
  return { ...row, live: row.live || r.state === 'running', actions: r.actions, listWhenIdle: r.listWhenIdle, engine: r.engine, compactable }
}

export function quitListed(rows: readonly QuitRow[]): string[] {
  return nearLimitOrder([], rows.filter((r) => r.live || r.compactable))
}

export function quitCompactTip(r: QuitRow): string | undefined {
  return r.live ? nearLimitStopTip(r) : undefined
}

export const quitSize = (tokens: number): string => `${Math.round(tokens / 1000)}k`
