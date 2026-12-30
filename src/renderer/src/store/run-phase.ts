// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { without } from './session-sweep'
import type { State } from './types'

export interface RunPhase {
  compacting?: true
  awaitingCompact?: true
  clearingContext?: true
  recompacted?: true
  turnDone?: true
  retrying?: { attempt: number; max: number; resetsAt?: number }
  apiWait?: { since: number }
}

export type PhasePatch = { [K in keyof RunPhase]?: RunPhase[K] | undefined }

const NO_PHASE: RunPhase = {}

export const compactRun = (s: Pick<State, 'runPhase' | 'runMeta'>, sid: string): boolean =>
  !!s.runPhase[sid]?.awaitingCompact || !!s.runMeta[sid]?.idleCompact

export function patchPhase(s: Pick<State, 'runPhase'>, sid: string, patch: PhasePatch): Partial<State> {
  const prev = s.runPhase[sid] ?? NO_PHASE
  const keys = Object.keys(patch) as (keyof RunPhase)[]
  if (keys.every((k) => prev[k] === patch[k])) return {}
  const next: Record<string, unknown> = { ...prev, ...patch }
  for (const k of keys) if (next[k] === undefined) delete next[k]
  if (!Object.keys(next).length) return { runPhase: without(s.runPhase, sid) }
  return { runPhase: { ...s.runPhase, [sid]: next as RunPhase } }
}
