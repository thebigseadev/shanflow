// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistorySyncMode } from '@shared/protocol'

export interface HistorySyncStatePort {
  mode(): HistorySyncMode
  setMode(mode: HistorySyncMode): void
  dismissed(): string[]
  dismiss(path: string): void
  undismiss(path: string): void
}
