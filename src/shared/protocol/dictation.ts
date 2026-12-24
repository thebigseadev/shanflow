// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export type DictationLang = 'en' | 'vi'

export type DictationModel =
  | { state: 'absent' | 'failed' | 'ready'; bytes: number }
  | { state: 'downloading'; bytes: number; received: number }
  | { state: 'unsupported' }

export type DictationUnheard = 'notready' | 'lastwords'

export type DictationEvent =
  | { type: 'dictation.model'; model: DictationModel }
  | { type: 'dictation.ready' }
  | { type: 'dictation.text'; text: string; final: boolean }
  | { type: 'dictation.settled'; unheard?: DictationUnheard }
  | { type: 'dictation.failed' }

export interface DictationApi {
  getDictationModel(): Promise<DictationModel>
  downloadDictationModel(): Promise<DictationModel>
  cancelDictationDownload(): Promise<DictationModel>
  removeDictationModel(): Promise<DictationModel>
  askMicrophone(): Promise<boolean>
  openMicrophoneSettings(): Promise<void>
  startDictation(lang: DictationLang): Promise<void>
  dictationAudio(samples: Float32Array): Promise<void>
  stopDictation(): Promise<void>
  cancelDictation(): Promise<void>
}
