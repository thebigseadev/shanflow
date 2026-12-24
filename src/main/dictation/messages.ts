// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { DictationLang } from '@shared/protocol'

export type WorkerInput =
  | { type: 'load'; dir: string }
  | { type: 'start'; lang: DictationLang; dir: string }
  | { type: 'audio'; samples: Float32Array }
  | { type: 'stop' }
  | { type: 'cancel' }

export type WorkerOutput =
  | { type: 'ready'; backend: string }
  | { type: 'heard'; text: string; final: boolean }
  | { type: 'settled' }
  | { type: 'failed'; reason: string }
