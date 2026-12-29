// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { DictationLang, DictationModel } from '@shared/protocol'
import type { EventHandlers, EventOf, Slice } from './kit'

const api = window.api

type Feed = EventOf<'dictation.ready' | 'dictation.text' | 'dictation.settled' | 'dictation.failed'>
const listeners = new Set<(e: Feed) => void>()

export function onDictationFeed(listener: (e: Feed) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const feed = (e: Feed): void => listeners.forEach((l) => l(e))

export type DictateBox = 'main' | 'side'

export interface DictationSlice {
  dictationModel: DictationModel | null
  dictationLanguage: DictationLang | null
  dictateRequest: { box: DictateBox } | null
  loadDictationModel(): Promise<DictationModel>
  downloadDictationModel(): Promise<DictationModel>
  cancelDictationDownload(): Promise<void>
  removeDictationModel(): Promise<void>
  setDictationLanguage(lang: DictationLang | null): void
  requestDictate(box?: DictateBox): void
}

export const createDictationSlice: Slice<DictationSlice> = (set) => ({
  dictationModel: null,
  dictationLanguage: null,
  dictateRequest: null,
  loadDictationModel: async () => {
    const [model, settings] = await Promise.all([api.getDictationModel(), api.getSettings()])
    set({ dictationModel: model, dictationLanguage: settings?.dictationLanguage ?? null })
    return model
  },
  downloadDictationModel: async () => {
    const model = await api.downloadDictationModel()
    set({ dictationModel: model })
    return model
  },
  cancelDictationDownload: async () => {
    set({ dictationModel: await api.cancelDictationDownload() })
  },
  removeDictationModel: async () => {
    set({ dictationModel: await api.removeDictationModel() })
  },
  setDictationLanguage: (lang) => {
    set({ dictationLanguage: lang })
    void api.saveSettings({ dictationLanguage: lang })
  },
  requestDictate: (box = 'main') => set({ dictateRequest: { box } })
})

export const dictationEvents: EventHandlers<'dictation.model' | 'dictation.ready' | 'dictation.text' | 'dictation.settled' | 'dictation.failed'> = {
  'dictation.model': (set, _get, e) => set({ dictationModel: e.model }),
  'dictation.ready': (_set, _get, e) => feed(e),
  'dictation.text': (_set, _get, e) => feed(e),
  'dictation.settled': (_set, _get, e) => feed(e),
  'dictation.failed': (_set, _get, e) => feed(e)
}
