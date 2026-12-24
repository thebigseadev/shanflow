// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, NearLimitSessionRow, NearLimitWarning } from '@shared/protocol'
import type { EventHandlers, Slice } from './kit'
import { trace } from '../../components/lib/trace'

const api = window.api
const evlog = trace('event')
const log = trace('near-limit')

export interface NearLimitSlice {
  nearLimit: NearLimitWarning[]
  nearLimitSessions: NearLimitSessionRow[]
  loadNearLimit(): Promise<void>
  loadNearLimitSessions(): Promise<void>
  keepGoingNearLimit(engine?: AgentEngine): void
  stopForPlanLimit(sessionId: string): Promise<void>
}

export const createNearLimitSlice: Slice<NearLimitSlice> = (set, get) => ({
  nearLimit: [],
  nearLimitSessions: [],

  loadNearLimit: async () => {
    const standing = await api.getNearLimitWarnings()
    set((s) => ({
      nearLimit: [...standing.filter((w) => !s.nearLimit.some((n) => n.windowId === w.windowId)), ...s.nearLimit]
    }))
  },

  loadNearLimitSessions: async () => {
    set({ nearLimitSessions: await api.getNearLimitSessions() })
  },

  keepGoingNearLimit: (engine) => {
    const answered = get().nearLimit.filter((w) => engine === undefined || w.engine === engine)
    api.answerNearLimit(answered.map((w) => w.windowId)).catch(() => {})
    set((s) => {
      const nearLimit = s.nearLimit.filter((w) => !answered.includes(w))
      return { nearLimit, ...(nearLimit.length === 0 ? { nearLimitSessions: [] } : {}) }
    })
  },

  stopForPlanLimit: (sessionId) => {
    const queue = get().queueView[sessionId]
    const held = queue && !queue.paused ? queue.items.length : 0
    if (held) get().setQueuePaused(sessionId, true)
    log('stop', { sid: sessionId, held })
    return api.interrupt(sessionId, { endAgents: true }).catch(() => {})
  }
})

export const nearLimitEvents: EventHandlers<'plan.nearLimit' | 'plan.nearLimitLeft'> = {
  'plan.nearLimit': (set, _get, e) => {
    evlog('plan.nearLimit', { window: e.warning.windowId, used: e.warning.used })
    set((s) => ({
      nearLimit: s.nearLimit.some((w) => w.windowId === e.warning.windowId)
        ? s.nearLimit.map((w) => (w.windowId === e.warning.windowId ? e.warning : w))
        : [...s.nearLimit, e.warning]
    }))
  },
  'plan.nearLimitLeft': (set, _get, e) => {
    evlog('plan.nearLimitLeft', { windows: e.windowIds })
    set((s) => {
      const nearLimit = s.nearLimit.filter((w) => !e.windowIds.includes(w.windowId))
      return { nearLimit, ...(nearLimit.length === 0 ? { nearLimitSessions: [] } : {}) }
    })
  }
}
