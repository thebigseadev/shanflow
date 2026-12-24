// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session, SessionId } from './protocol'

type Ranked = Pick<Session, 'id' | 'pinRank'>

export const nextPinRank = (sessions: readonly Ranked[]): number =>
  sessions.reduce((top, s) => Math.max(top, s.pinRank ?? -1), -1) + 1

export function ranksInOrder(sessions: readonly Ranked[], ids: readonly SessionId[]): Map<string, number> {
  const held = new Map<string, number>(sessions.flatMap((s) => (s.pinRank === undefined ? [] : [[s.id, s.pinRank] as const])))
  const pinned = ids.filter((id) => held.has(id))
  const ranks = pinned.map((id) => held.get(id)!).sort((a, b) => a - b)
  return new Map(pinned.map((id, i) => [id, ranks[i]!]))
}
