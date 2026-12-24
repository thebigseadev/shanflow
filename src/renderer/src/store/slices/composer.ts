// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BrowserImage, PromptFile, PromptImage, SlashCommand } from '@shared/protocol'
import type { ComposerBlock, ComposerDoc, DocSeg, Forecast, SkillInfo, State } from '../types'
import { joinDocs, textDoc } from '../composer-doc'
import { fromPalette } from '../skills'
import type { EventHandlers, Slice } from './kit'
import { createDictationSlice, type DictationSlice } from './dictation'

const api = window.api

export function resolveForecast(s: State, sid: string): Partial<State> {
  const { [sid]: _f, ...forecast } = s.forecast
  const { [sid]: _d, ...forecastDismissed } = s.forecastDismissed
  return { forecast, forecastDismissed }
}

export interface ComposerSlice {
  drafts: Record<string, string>
  imageDrafts: Record<string, PromptImage[]>
  fileDrafts: Record<string, PromptFile[]>
  blockDrafts: Record<string, ComposerBlock[]>
  docDrafts: Record<string, { text: string; segs: DocSeg[] }>
  pendingQuote: { text: string } | null
  pendingBrowserImage: { name: string; image: BrowserImage } | null
  pendingComposer: 'attach' | 'style' | 'review' | null
  pendingRestore: { doc: ComposerDoc; focus: boolean } | null
  parkedRestores: Record<string, ComposerDoc>
  unsentPrompts: Record<string, { text: string; at: number }[]>
  skills: Record<string, SkillInfo[]>
  commands: Record<string, SlashCommand[]>
  forecast: Record<string, Forecast | null>
  forecastDismissed: Record<string, true>

  setDraft(sessionId: string, text: string): void
  setImageDraft(sessionId: string, images: PromptImage[]): void
  setFileDraft(sessionId: string, files: PromptFile[]): void
  setBlockDraft(sessionId: string, blocks: ComposerBlock[]): void
  setDocDraft(sessionId: string, text: string, segs: DocSeg[]): void
  quoteToComposer(text: string): void
  clearPendingQuote(): void
  clearPendingBrowserImage(): void
  clearPendingRestore(): void
  requestRestore(text: string, images?: PromptImage[]): void
  restoreDoc(sessionId: string, doc: ComposerDoc, focus?: boolean): void
  takeParkedRestore(key: string): ComposerDoc | undefined
  requestComposer(what: 'attach' | 'style' | 'review'): void
  clearPendingComposer(): void
  seedCommands(sessionId: string, fresh?: boolean): Promise<void>
  loadSkills(projectId: string): Promise<void>
  setForecast(sessionId: string, f: Forecast | null): void
  dismissForecast(sessionId: string): void
  contextPanelPing: number
  openContextPanel(): void
}

export const createComposerSlice: Slice<ComposerSlice & DictationSlice> = (set, get, store) => ({
  ...createDictationSlice(set, get, store),
  drafts: {},
  imageDrafts: {},
  fileDrafts: {},
  blockDrafts: {},
  docDrafts: {},
  pendingQuote: null,
  pendingBrowserImage: null,
  pendingComposer: null,
  pendingRestore: null,
  parkedRestores: {},
  unsentPrompts: {},
  skills: {},
  commands: {},
  forecast: {},
  forecastDismissed: {},
  contextPanelPing: 0,

  setDraft: (sessionId, text) =>
    set((s) => {
      if (text) {
        if (s.drafts[sessionId] === text) return s
        return { drafts: { ...s.drafts, [sessionId]: text } }
      }
      if (s.drafts[sessionId] === undefined) return s
      const { [sessionId]: _, ...rest } = s.drafts
      return { drafts: rest }
    }),

  setImageDraft: (sessionId, images) =>
    set((s) => {
      if (images.length) return { imageDrafts: { ...s.imageDrafts, [sessionId]: images } }
      if (s.imageDrafts[sessionId] === undefined) return s
      const { [sessionId]: _, ...rest } = s.imageDrafts
      return { imageDrafts: rest }
    }),

  setFileDraft: (sessionId, files) =>
    set((s) => {
      if (files.length) return { fileDrafts: { ...s.fileDrafts, [sessionId]: files } }
      if (s.fileDrafts[sessionId] === undefined) return s
      const { [sessionId]: _, ...rest } = s.fileDrafts
      return { fileDrafts: rest }
    }),

  setBlockDraft: (sessionId, blocks) =>
    set((s) => {
      if (blocks.length) return { blockDrafts: { ...s.blockDrafts, [sessionId]: blocks } }
      if (s.blockDrafts[sessionId] === undefined) return s
      const { [sessionId]: _, ...rest } = s.blockDrafts
      return { blockDrafts: rest }
    }),

  setDocDraft: (sessionId, text, segs) => set((s) => ({ docDrafts: { ...s.docDrafts, [sessionId]: { text, segs } } })),

  quoteToComposer: (text) => set({ pendingQuote: { text } }),
  clearPendingQuote: () => set((s) => (s.pendingQuote === null ? s : { pendingQuote: null })),
  clearPendingBrowserImage: () => set((s) => (s.pendingBrowserImage === null ? s : { pendingBrowserImage: null })),
  clearPendingRestore: () => set((s) => (s.pendingRestore === null ? s : { pendingRestore: null })),
  requestRestore: (text, images) => set({ pendingRestore: { doc: textDoc(text, images), focus: true } }),
  restoreDoc: (sessionId, doc, focus = false) =>
    set((s) => {
      if (sessionId === s.activeId || (sessionId === 'new' && s.view === 'new')) {
        const p = s.pendingRestore
        return { pendingRestore: p ? { doc: joinDocs([doc, p.doc]), focus: p.focus || focus } : { doc, focus } }
      }
      const parked = s.parkedRestores[sessionId]
      return { parkedRestores: { ...s.parkedRestores, [sessionId]: parked ? joinDocs([doc, parked]) : doc } }
    }),
  takeParkedRestore: (key) => {
    const doc = get().parkedRestores[key]
    if (doc) {
      set((s) => {
        const { [key]: _, ...rest } = s.parkedRestores
        return { parkedRestores: rest }
      })
    }
    return doc
  },
  requestComposer: (what) => set({ pendingComposer: what }),
  clearPendingComposer: () => set((s) => (s.pendingComposer ? { pendingComposer: null } : s)),

  async seedCommands(sessionId, fresh) {
    if (!fresh && sessionId in get().commands) return
    const cmds = await api.listCommands(sessionId).catch(() => null)
    if (!cmds) return
    set((s) => (!fresh && sessionId in s.commands ? s : { commands: { ...s.commands, [sessionId]: cmds } }))
  },

  async loadSkills(projectId) {
    const items = await api.listProjectPalette(projectId).catch(() => null)
    if (!items) return
    set((s) => ({ skills: { ...s.skills, [projectId]: fromPalette(items) } }))
  },

  setForecast: (sessionId, f) => set((s) => ({ forecast: { ...s.forecast, [sessionId]: f } })),
  dismissForecast: (sessionId) =>
    set((s) => ({ forecastDismissed: { ...s.forecastDismissed, [sessionId]: true } })),
  openContextPanel: () => set((s) => ({ contextPanelPing: s.contextPanelPing + 1 }))
})

export const composerEvents: EventHandlers<'commands.updated'> = {
  'commands.updated': (set, _get, e) =>
    set((s) => ({ commands: { ...s.commands, [e.sessionId]: e.commands } }))
}
