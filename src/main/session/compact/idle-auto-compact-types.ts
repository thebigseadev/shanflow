// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ColdWriteReason, OptionOverrides } from '@shared/protocol'

export interface AutoCompactHost {
  isRunning(sessionId: string): boolean
  runTurn(sessionId: string, prompt: string, perCall: OptionOverrides): void
}

export interface WarmState {
  isParked(sessionId: string): boolean
  warmAt(sessionId: string): number | undefined
  compactionBurnReason(sessionId: string): ColdWriteReason | undefined
  readPlan(sessionId: string): Promise<void> | undefined
}

export interface GateHandOff {
  hold(): boolean
  held(): boolean
}
