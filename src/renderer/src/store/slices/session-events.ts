// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { trace } from '../../components/lib/trace'
import { holdsAnchor } from '../turn-settle'
import type { EventHandlers } from './kit'
import { turnRunning } from '../session-status'
import { toConversation } from '../to-conversation'
import { takeOwnTurnEnd } from '../history-merge'

const log = trace('store')

export const TRANSCRIPT_SETTLE_MS = 800
const reloadSettleTimers = new Map<string, ReturnType<typeof setTimeout>>()
const tailOnly = new Set<string>()

export const sessionsEvents: EventHandlers<
  'presence' | 'sessions.refreshed' | 'transcript.changed' | 'attention.open' | 'changePoint.gloss'
> = {
  'presence': (_set, get, e) => {
    get().applyPresence(e.runningAgentSessionIds)
    get().applyBurnRoster(e.atRisk ?? [])
    get().applyWarmth(e.warmSessionIds)
  },

  'sessions.refreshed': (_set, get, _e) => {
    get().refreshSessions()
  },

  'transcript.changed': (set, get, e) => {
    const sess = get().sessions.find((x) => x.agentSessionId === e.agentSessionId)
    if (!sess) return
    const sid = sess.id
    if (takeOwnTurnEnd(sid)) tailOnly.add(sid)
    clearTimeout(reloadSettleTimers.get(sid))
    reloadSettleTimers.set(
      sid,
      setTimeout(() => {
        reloadSettleTimers.delete(sid)
        const tail = tailOnly.delete(sid)
        const s = get()
        const loaded = s.historyState[sid] === 'loaded'
        if (sid === s.activeId && !turnRunning(s, sid)) {
          log('transcript.changed', { sid, reload: true, tail })
          if (tail && loaded) void get().reloadHistory(sid, { tail: true })
          else get().reloadHistory(sid)
        } else if (loaded && !tail) set({ historyState: { ...s.historyState, [sid]: 'owed' } })
      }, TRANSCRIPT_SETTLE_MS)
    )
  },

  'attention.open': (_set, get, e) => {
    void toConversation(get, () => get().openSession(e.sessionId))
  },

  'changePoint.gloss': (set, get, e) => {
    const sid = e.sessionId
    const uuid = e.checkpointUuid
    const matched = (get().threads[sid] ?? []).some((it) => holdsAnchor(it) && it.checkpointUuid === uuid)
    if (matched) {
      set((s) => ({
        threads: {
          ...s.threads,
          [sid]: (s.threads[sid] ?? []).map((it) =>
            holdsAnchor(it) && it.checkpointUuid === uuid && it.gloss?.state !== 'ready'
              ? { ...it, gloss: e.gloss }
              : it
          )
        }
      }))
    } else {
      set((s) => ({ glossBuffer: { ...s.glossBuffer, [uuid]: e.gloss } }))
    }
  }
}
