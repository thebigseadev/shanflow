// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryCandidate, HistorySyncMode } from '@shared/protocol'
import type { EventHandlers, Slice } from './kit'
import { trace } from '../../components/lib/trace'

const api = window.api
const log = trace('store')

export interface HistorySyncSlice {
  historyOffer: HistoryCandidate[] | null
  historyChecked: boolean
  historyMode: HistorySyncMode | null
  checkHistorySync(): Promise<void>
  offerHistoryAgain(): Promise<void>
  applyHistorySync(paths: string[], auto: boolean, skipped?: string[]): Promise<void>
  closeHistoryOffer(never: boolean): void
  loadHistoryMode(): Promise<void>
  setHistoryMode(mode: HistorySyncMode): void
}

export const createHistorySyncSlice: Slice<HistorySyncSlice> = (set, get) => ({
  historyOffer: null,
  historyChecked: false,
  historyMode: null,

  checkHistorySync: async () => {
    if (get().historyChecked) return
    set({ historyChecked: true })
    try {
      const check = await api.checkHistorySync()
      log('history.check', { mode: check.mode })
      set({ historyMode: check.mode })
      if (check.mode === 'unset' && check.candidates.length) set({ historyOffer: check.candidates })
    } catch (e) {
      log('history.check.failed', { error: e instanceof Error ? e.message : String(e) })
    }
  },

  offerHistoryAgain: async () => {
    const found = await api.scanHistory()
    set({ historyOffer: found.filter((c) => !c.alreadyAdded) })
  },

  applyHistorySync: async (paths, auto, skipped = []) => {
    const mode = auto ? 'auto' : 'off'
    set({ historyOffer: null, historyMode: mode })
    const { added } = await api.applyHistorySync(paths, mode, skipped)
    log('history.applied', { chosen: paths.length, added })
  },

  closeHistoryOffer: (never) => {
    set({ historyOffer: null })
    if (never) get().setHistoryMode('off')
  },

  loadHistoryMode: async () => {
    set({ historyMode: await api.getHistorySyncMode() })
  },

  setHistoryMode: (mode) => {
    set({ historyMode: mode })
    void api.setHistorySyncMode(mode)
  }
})

export const historySyncEvents: EventHandlers<'projects.synced'> = {
  'projects.synced': (set, get, e) => {
    void api.listProjects().then((projects) => {
      const fresh = new Set(e.projectIds)
      set((s) => ({
        projects,
        expanded: { ...s.expanded, ...Object.fromEntries(e.projectIds.map((id) => [id, true])) },
        scanning: { ...s.scanning, ...Object.fromEntries(e.projectIds.map((id) => [id, true])) },
        selectedProjectId: s.selectedProjectId ?? projects.find((p) => fresh.has(p.id))?.id ?? null,
        view: s.view === 'firstrun' ? 'new' : s.view,
        firstRun: false,
        playgroundPicked: s.firstRun ? false : s.playgroundPicked
      }))
      get().refreshSessions()
    })
  }
}
