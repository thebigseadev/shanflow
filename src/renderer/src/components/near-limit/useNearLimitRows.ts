// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { AgentEngine } from '@shared/protocol'
import { namedNearLimitEngine } from '@shared/near-limit'
import { useStore } from '../../store'
import { lastKnownAuth } from '../../store/engine-ready'
import { shownStatuses } from '../../store/session-status'
import { nearLimitOrder, nearLimitRow, tasksStopEnds, type NearLimitListing } from '../lib/near-limit'

const LIST_REFRESH_MS = 30_000

export function useNamedEngine(engine: AgentEngine): AgentEngine | undefined {
  return useStore((s) => namedNearLimitEngine(engine, lastKnownAuth(s)))
}

export function useNearLimitRoster(): void {
  const load = useStore((s) => s.loadNearLimitSessions)
  useEffect(() => {
    const read = (): void => void load().catch(() => {})
    read()
    const timer = setInterval(read, LIST_REFRESH_MS)
    return () => clearInterval(timer)
  }, [load])
}

export function useNearLimitRows(engine: AgentEngine, kept: ReadonlySet<string>): NearLimitListing[] {
  const roster = useStore((s) => s.nearLimitSessions)
  const statuses = useStore(shownStatuses)
  const tasks = useStore(useShallow(tasksStopEnds))
  const queueView = useStore((s) => s.queueView)
  const own = roster.filter((r) => r.engine === engine)
  const [seen, setSeen] = useState<{ roster: typeof roster; order: string[]; rows: typeof own }>({ roster, order: [], rows: own })

  const carried = seen.rows.filter((r) => kept.has(r.sessionId) && !own.some((o) => o.sessionId === r.sessionId))
  const stamped = [...own, ...carried]
  const rows = stamped.map((r) => ({ ...nearLimitRow(r, { statuses, queueView }, tasks[r.sessionId] ?? 0), actions: r.actions, listWhenIdle: r.listWhenIdle }))
  if (seen.roster !== roster) setSeen({ roster, order: nearLimitOrder(seen.order, rows), rows: stamped })
  const byId = new Map(rows.map((r) => [r.sessionId, r]))
  return seen.order.flatMap((id) => byId.get(id) ?? [])
}
