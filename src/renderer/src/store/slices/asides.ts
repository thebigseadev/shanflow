// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AsideLookupAnswer, AsideMessageRef, PromptImage } from '@shared/protocol'
import type { AsidePage, AsideQuote, AsideReveal, AsideState } from '../types'
import { usage } from '../../usage'
import { bestEffort } from '../best-effort'
import { showAsides } from './aside-placement'
import {
  EXPLAIN_SIMPLY_PROMPT,
  createAside,
  findAside,
  inFlight,
  messageRef,
  scopeFor,
  userTurns
} from '../aside-model'
import { answerLookup, declineSession, loadPanel, deleteAsk, patchPanel, retryAsk, runAsk, stopAsk, type AsideCtx } from '../aside-asks'
import type { Slice } from './kit'

export { asidesEvents } from '../aside-asks'

const api = window.api

const backOf = (page: AsidePage): string | undefined =>
  page.at === 'aside' ? page.id : page.at === 'new' ? page.back : undefined

const NO_DRAFT = { draft: '', draftImages: [] }

const newPage = (st: AsideState, quote?: AsideQuote): AsidePage => ({ at: 'new', back: backOf(st.page), quote })

export interface AsidesSlice {
  asides: Record<string, AsideState>
  asideReveal: AsideReveal | null
  openNewAside(): void
  seedAsideAttach(text: string, message?: AsideMessageRef): void
  clearAsideAttach(): void
  quoteInAside(text: string): void
  leaveNewAside(): void
  closeAsideItem(): void
  openAside(id: string): void
  setAsideDraft(text: string): void
  addAsideImages(images: PromptImage[]): void
  removeAsideImage(index: number): void
  submitAside(sessionId: string): void
  startAside(sessionId: string, question: string, quote?: AsideQuote, images?: PromptImage[]): Promise<void>
  explainSimply(sessionId: string, message: { id: string; text: string }): void
  stopAside(sessionId: string, asideId: string): void
  retryAside(sessionId: string, asideId: string): void
  deleteAside(sessionId: string, asideId: string): void
  answerAsideLookup(sessionId: string, lookupId: string, answer: AsideLookupAnswer): void
  loadAsides(sessionId: string): void
  prepareAside(sessionId: string): void
  releaseAside(sessionId: string): void
  showAsideMessage(sessionId: string, message: AsideMessageRef): void
  clearAsideReveal(): void
}

export const createAsidesSlice: Slice<AsidesSlice> = (set, get) => {
  const onActive = (change: (st: AsideState) => Partial<AsideState> | null): void => {
    const id = get().activeId
    if (id) patchPanel(set, id, change)
  }
  const turns = (sid: string): number => userTurns(get().threads[sid])
  const ctx = (sid: string): AsideCtx => ({ set, get, sid })

  return {
    asides: {},
    asideReveal: null,

    openNewAside: () => {
      const o = showAsides(get)
      onActive((st) => ({ ...o, page: st.page.at === 'new' ? st.page : newPage(st) }))
    },

    seedAsideAttach: (text, message) => {
      const o = showAsides(get)
      onActive((st) => ({ ...o, page: newPage(st, { text, message }) }))
    },

    clearAsideAttach: () => onActive((st) => (st.page.at === 'list' ? null : { page: { ...st.page, quote: undefined } })),

    quoteInAside: (text) => onActive((st) => (st.page.at === 'list' ? null : { page: { ...st.page, quote: { text } } })),

    leaveNewAside: () =>
      onActive((st) => {
        if (st.page.at !== 'new') return null
        const back = findAside(st, st.page.back)
        return { page: back ? { at: 'aside', id: back.id } : { at: 'list' }, ...NO_DRAFT }
      }),

    openAside: (id) => onActive(() => ({ page: { at: 'aside', id }, ...NO_DRAFT })),

    closeAsideItem: () => onActive((st) => (st.page.at === 'list' ? null : { page: { at: 'list' } })),

    setAsideDraft: (text) => onActive(() => ({ draft: text })),

    addAsideImages: (images) => onActive((st) => ({ draftImages: [...st.draftImages, ...images] })),

    removeAsideImage: (index) => onActive((st) => ({ draftImages: st.draftImages.filter((_, i) => i !== index) })),

    submitAside: (sessionId) => {
      const st = get().asides[sessionId]
      if (!st) return
      const question = st.draft.trim()
      const images = st.draftImages.length ? st.draftImages : undefined
      if (!question && !images) return
      const shown = st.page.at === 'aside' ? findAside(st, st.page.id) : undefined
      if (shown && inFlight(shown)) return
      if (shown) {
        const quote = st.page.at === 'aside' ? st.page.quote?.text : undefined
        patchPanel(set, sessionId, () => ({ ...NO_DRAFT, page: { at: 'aside', id: shown.id } }))
        void runAsk(ctx(sessionId), shown.id, { question, images, quote, turnsAtAsk: turns(sessionId) })
        return
      }
      void get().startAside(sessionId, question, st.page.at === 'new' ? st.page.quote : undefined, images)
    },

    startAside: (sessionId, question, quote, images) => {
      const at = turns(sessionId)
      const aside = createAside(crypto.randomUUID(), scopeFor(at, quote), Date.now(), get().asideSimple)
      const o = showAsides(get)
      patchPanel(set, sessionId, (st) => ({ ...o, list: [...st.list, aside], page: { at: 'aside', id: aside.id }, ...NO_DRAFT }))
      return runAsk(ctx(sessionId), aside.id, { question, images, quote: quote?.text, turnsAtAsk: at })
    },

    explainSimply: (sessionId, { id, text }) => {
      usage.count('breakDown.used')
      const aside = createAside(crypto.randomUUID(), { kind: 'explain', message: messageRef(id, text) }, Date.now(), get().asideSimple)
      const o = showAsides(get)
      patchPanel(set, sessionId, (st) => ({ ...o, list: [...st.list, aside], page: { at: 'aside', id: aside.id }, ...NO_DRAFT }))
      void runAsk(ctx(sessionId), aside.id, { question: EXPLAIN_SIMPLY_PROMPT, turnsAtAsk: turns(sessionId) })
    },

    stopAside: (sessionId, asideId) => stopAsk(ctx(sessionId), asideId),

    retryAside: (sessionId, asideId) => void retryAsk(ctx(sessionId), asideId, turns(sessionId)),

    deleteAside: (sessionId, asideId) => deleteAsk(set, sessionId, asideId),

    answerAsideLookup: (sessionId, lookupId, answer) => answerLookup(set, sessionId, lookupId, answer),

    loadAsides: (sessionId) => loadPanel(set, get, sessionId),

    prepareAside: (sessionId) => bestEffort(api.prepareAside(sessionId), 'prepareAside'),

    releaseAside: (sessionId) => {
      declineSession(set, sessionId)
      bestEffort(api.releaseAside(sessionId), 'releaseAside')
    },

    showAsideMessage: (sessionId, message) => set({ asideReveal: { sessionId, message } }),

    clearAsideReveal: () => set({ asideReveal: null })
  }
}
