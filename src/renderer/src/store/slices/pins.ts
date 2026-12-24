// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionId } from '@shared/protocol'
import { nextPinRank, ranksInOrder } from '@shared/pins'
import type { StoreSet } from './kit'

const api = window.api

export interface PinActions {
  pinSession(id: SessionId, pinned: boolean): void
  reorderPins(ids: SessionId[]): void
}

export const pinActions = (set: StoreSet): PinActions => ({
  pinSession: (id, pinned) => {
    set((s) => {
      const pinRank = pinned ? nextPinRank(s.sessions) : undefined
      return { sessions: s.sessions.map((x) => (x.id === id ? { ...x, pinRank } : x)) }
    })
    api.pinSession(id, pinned).catch(() => {})
  },

  reorderPins: (ids) => {
    set((s) => {
      const ranks = ranksInOrder(s.sessions, ids)
      return { sessions: s.sessions.map((x) => (ranks.has(x.id) ? { ...x, pinRank: ranks.get(x.id) } : x)) }
    })
    api.savePinOrder(ids).catch(() => {})
  }
})
