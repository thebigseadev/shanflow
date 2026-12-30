// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { COMPACT_CONTINUATION_PREFIX } from '../../transcript'

export interface Generation {
  readonly tid: string
  streamed: boolean
  started: boolean
  taken: boolean
  produced: boolean
  compacted: boolean
  lastText: string
  stopRequested: boolean
  interruptAnnounced: boolean
  checkpointUuid?: string | undefined
}

export const generation = (tid: string): Generation => ({
  tid,
  streamed: false,
  started: false,
  taken: false,
  produced: false,
  compacted: false,
  lastText: '',
  stopRequested: false,
  interruptAnnounced: false
})

export const begun = (g: Generation): boolean => g.started || g.streamed

export const continues = (g: Generation): boolean =>
  g.compacted && g.lastText.trimStart().startsWith(COMPACT_CONTINUATION_PREFIX)
