// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionMapCommand } from '@shared/protocol'
import { BUSIEST_TO_ADD } from '@shared/session-map/map-limits'
import { arrangeBoxes, placeSessions } from '@shared/session-map/map-placing'
import { isOnMap, saysTheSame } from '@shared/session-map/map-rules'
import { getT } from '../../i18n'
import { nameIn, placingOf, rootIn, settled } from './map-facts'
import { NOTHING_FILTERED, type MapSlice } from './map-kit'
import { dispatcherNotice, takenOffNotice } from './map-notices'
import type { MapActing, MapState } from './map-state'

const api = window.api

export const createMapActing: MapSlice<MapActing> = (set, get) => {
  async function send(commands: SessionMapCommand[], then: (s: MapState) => Partial<MapState> = () => ({})): Promise<boolean> {
    const projectId = get().projectId!
    const result = await api.sessionMapApply(projectId, commands)
    if (!result.ok) return false
    if (get().projectId === projectId) set((s) => ({ ...settled(s, { map: result.map }), notice: null, ...then(s) }))
    return true
  }

  const refitted = (s: MapState): Partial<MapState> => ({ refits: s.refits + 1 })
  const revealSoon = (sessionId: string): void => void requestAnimationFrame(() => get().canvas?.reveal(sessionId))

  return {
    apply: (commands) => send(commands),
    undo: async () => {
      const projectId = get().projectId!
      if (!get().map?.undoSteps) return
      get().clearAll()
      const result = await api.sessionMapUndo(projectId)
      if (result.ok && get().projectId === projectId) set((s) => settled(s, { map: result.map }))
    },
    arrange: async () => {
      get().clearAll()
      const arranged = arrangeBoxes(placingOf(get()))
      await send([{ op: 'place', boxes: arranged }], (s) => ({ ...refitted(s), notice: { text: getT()('session-map.notice.arranged'), action: 'undo' } }))
    },
    addBusiest: async () => {
      set(NOTHING_FILTERED)
      const placed = placeSessions(get().ranking.slice(0, BUSIEST_TO_ADD), placingOf(get()))
      if (placed.length) await send([{ op: 'place', boxes: placed }], refitted)
    },
    addSession: async (sessionId, at) => {
      set(NOTHING_FILTERED)
      const root = rootIn(get().sessions, sessionId)
      if (isOnMap(get().shown, root)) set({ notice: { text: getT()('session-map.drag.there') } })
      else if (!(await send([{ op: 'place', boxes: at ? [{ sessionId: root, ...at }] : placeSessions([root], placingOf(get())) }]))) return
      revealSoon(root)
    },
    moveBox: async (sessionId, to) => {
      const map = get().map!
      const moved = { ...map.boxes.find((b) => b.sessionId === sessionId)!, ...to }
      set(settled(get(), { map: { ...map, boxes: map.boxes.map((b) => (b.sessionId === sessionId ? moved : b)) } }))
      await send([{ op: 'place', boxes: [moved] }])
    },
    takeOff: async (sessionId) => {
      const { shown, sessions, clearAll } = get()
      const guidelines = shown.guidelines.filter((g) => g.from === sessionId || g.to === sessionId).length
      const notice = takenOffNotice(nameIn(sessions, sessionId), guidelines, shown.dispatcher === sessionId)
      clearAll()
      await send([{ op: 'take_off', sessionId }], () => ({ notice }))
    },
    toggleDispatcher: async (sessionId) => {
      const { shown, sessions } = get()
      const marking = shown.dispatcher !== sessionId
      const was = shown.dispatcher && nameIn(sessions, shown.dispatcher)
      const notice = dispatcherNotice(nameIn(sessions, sessionId), was, marking)
      await send([{ op: 'mark_dispatcher', sessionId: marking ? sessionId : null }], () => ({ notice }))
    },
    guide: async (from, to, said) => {
      const old = get().shown.guidelines.find((g) => g.from === from && g.to === to)
      const saved = (old && saysTheSame(old, said)) || (await send([{ op: 'guide', from, to, ...said }]))
      if (saved) get().selectPair(from, to)
      return saved
    },
    unguide: async (from, to) => {
      await send([{ op: 'unguide', from, to }], () => ({ notice: { text: getT()('session-map.notice.removed'), action: 'undo' } }))
    }
  }
}
