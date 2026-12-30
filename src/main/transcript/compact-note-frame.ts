// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { TranscriptFrame } from '../history/transcript-frame'
import { extractText } from '../tool-format'

export const COMPACT_CONTINUATION_PREFIX = 'This session is being continued from a previous conversation'

export const isKeptCopy = (frame: TranscriptFrame): boolean => typeof frame.copyOf === 'string'

export const opensAsSummary = (frame: TranscriptFrame): boolean =>
  frame.type === 'user' && extractText(frame.message?.content).startsWith(COMPACT_CONTINUATION_PREFIX)

export const isCompactNote = (frame: TranscriptFrame): boolean => frame.rowSource === 'hook' && opensAsSummary(frame)

export const isCompactSummary = (frame: TranscriptFrame): boolean => !!frame.isCompactSummary || isCompactNote(frame)
