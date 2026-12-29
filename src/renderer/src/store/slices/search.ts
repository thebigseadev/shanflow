// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'
import { trace } from '../../components/lib/trace'
import type { Slice } from './kit'
import { toConversation } from '../to-conversation'
import { usage } from '../../usage'

const log = trace('store')

export interface SearchArrange {
  sort: 'date' | 'alphabet'
  group: 'project' | 'none'
}

export interface SearchSlice {
  archivedSessions: Session[]
  searchQuery: string
  searchProjectIds: string[]
  searchArrange: SearchArrange
  pendingOpenAt: { sessionId: string; anchor: number; ordinal: number; query: string } | null

  openSearch(): void
  setSearchQuery(q: string): void
  setSearchScope(projectIds: string[]): void
  setSearchArrange(a: SearchArrange): void
  openSearchHit(sessionId: string): Promise<void>
  openAtPassage(sessionId: string, anchor: number, ordinal: number): Promise<void>
  clearPendingOpenAt(): void
}

export const createSearchSlice: Slice<SearchSlice> = (set, get) => ({
  archivedSessions: [],
  searchQuery: '',
  searchProjectIds: [],
  searchArrange: { sort: 'date', group: 'none' },
  pendingOpenAt: null,

  openSearch() {
    const s = get()
    log('openSearch', { view: s.view })
    if (s.view === 'history') return
    usage.count('panel.opened', { panel: 'search' })
    s.openHistory()
  },

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSearchScope: (searchProjectIds) => set({ searchProjectIds }),
  setSearchArrange: (searchArrange) => set({ searchArrange }),

  async openSearchHit(sessionId) {
    const s = get()
    if (s.archivedSessions.some((x) => x.id === sessionId)) {
      log('unarchive-on-open', { sid: sessionId })
      await s.restoreSession(sessionId)
    }
    await toConversation(get, () => get().openFromHistory(sessionId))
  },

  async openAtPassage(sessionId, anchor, ordinal) {
    log('openAtPassage', { sid: sessionId, anchor, ordinal })
    set({
      pendingOpenAt: { sessionId, anchor, ordinal, query: get().searchQuery.trim() }
    })
    await get().openSearchHit(sessionId)
  },

  clearPendingOpenAt: () => set({ pendingOpenAt: null })
})
