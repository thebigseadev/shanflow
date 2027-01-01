// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardHistoryLine } from '@shared/protocol'
import { boardLineMoves } from '@shared/board/board-set-stage'

type History = readonly BoardHistoryLine[]

export class BoardReads {
  private readonly seen = new Map<string, Map<string, number>>()

  public saw(itemId: string, sessionId: string, history: History): void {
    const bySession = this.seen.get(itemId) ?? new Map<string, number>()
    this.seen.set(itemId, bySession.set(sessionId, history.length))
  }

  public unseenMove(itemId: string, session: { sessionId: string; name: string }, history: History): BoardHistoryLine | undefined {
    const at = history.findIndex((line) => line.actor.kind === 'user' && boardLineMoves(line))
    const move = history[at]
    if (!move) return undefined
    const changed = history.findIndex(({ actor }) => actor.kind === 'session' && actor.sessionId === session.sessionId)
    const known = Math.max(this.seen.get(itemId)?.get(session.sessionId) ?? 0, changed < 0 ? 0 : history.length - changed)
    const told = history.some((line) => line.at === move.at && line.action.endsWith(` · told ${session.name}`))
    return known === 0 || known >= history.length - at || told ? undefined : move
  }
}
