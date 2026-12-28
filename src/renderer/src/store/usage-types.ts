// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ColdWriteReason } from '@shared/protocol'

export interface SessionUsage {
  contextTokens: number
  contextWindow: number
  percentage?: number | undefined
  autoCompactAt?: number | undefined
  costUsd: number
  tokens: number
  coldWrite?: number | undefined
  coldWriteAt?: number | undefined
}

export interface Forecast {
  tokens: number
  reason: ColdWriteReason
  lastReplyAt?: number | undefined
}
