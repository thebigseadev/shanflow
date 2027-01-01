// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session, SessionMap, SessionMapCounts } from '@shared/protocol'
import { mapReadText } from '@shared/session-map/map-call-text'
import { busiestFirst, countTotals } from '@shared/session-map/map-counts'
import { mapSessions } from '@shared/session-map/map-family'
import { BUSIEST_TO_ADD } from '@shared/session-map/map-limits'
import { isOnMap } from '@shared/session-map/map-rules'
import type { MapTargets } from './map-target'

export function mapReadReply(map: SessionMap, counts: SessionMapCounts, project: { sessions: readonly Session[]; projectId: string; targets: MapTargets }): string {
  const { sessions, projectId, targets } = project
  const totals = countTotals(counts)
  const ids = map.boxes.map((box) => box.sessionId)
  const off = mapSessions(sessions, projectId).map((s) => s.id).filter((id) => !isOnMap(map, id) && totals.session(id) > 0)
  return mapReadText({
    you: targets.you,
    sessions: busiestFirst(ids, totals).map((id) => ({ session: targets.named(id), messages: totals.session(id), dispatcher: id === map.dispatcher })),
    guidelines: map.guidelines.map(({ from, to, words, description }) => ({ from: targets.named(from), to: targets.named(to), words, description })),
    pairs: ids
      .flatMap((a, i) => ids.slice(i + 1).map((b) => ({ a: targets.named(a), b: targets.named(b), aToB: totals.sent(a, b), bToA: totals.sent(b, a) })))
      .filter(({ aToB, bToA }) => aToB + bToA > 0)
      .sort((p, q) => q.aToB + q.bToA - p.aToB - p.bToA),
    offMap: busiestFirst(off, totals).slice(0, BUSIEST_TO_ADD).map((id) => ({ session: targets.named(id), messages: totals.session(id) }))
  })
}
