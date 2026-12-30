// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BaseEvent } from './domain'

export type CompactInitiator = 'manual' | 'auto' | 'auto-window' | 'auto-cap' | 'auto-ttl'

export interface CompactFacts {
  initiator?: CompactInitiator | undefined
  preTokens?: number | undefined
  postTokens?: number | undefined
  checkpointUuid?: string | undefined
}

export type CompactionEvent =
  | (BaseEvent & { type: 'compaction.run' })
  | (BaseEvent & { type: 'compaction.started'; initiator?: CompactInitiator })
  | (BaseEvent &
      CompactFacts & {
        type: 'compaction.ended'
        result: 'success' | 'failed' | 'skipped'
        summary?: string
        error?: string
      })
  | (BaseEvent & { type: 'compaction.resized'; preTokens: number; postTokens: number })
