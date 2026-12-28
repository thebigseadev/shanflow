// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export const SPAWN_MS = 180
export const SWEEP_STEP_MS = 30
export const SWEEP_LAG_CAP_MS = 450
export const SETTLE_LINGER_MS = SPAWN_MS + SWEEP_LAG_CAP_MS + 120
export const SWEEP_CAP = 48
const MIN_BURST_SPAWN_MS = 60
const FEATHER_WORDS = SPAWN_MS / SWEEP_STEP_MS

export type SpawnLedger = Set<number>

export interface SpawnState {
  seen: SpawnLedger
  capped: Set<number>
  hotUntil: Map<number, number>
  floor: number
  delays: Map<number, number>
  startAt: Map<number, number>
  durs: Map<number, number>
  nextAt: number
  lastEnd: number
  now: number
  step: number
  dur: number
  maxOff: number
}

export const newSpawnState = (floor = 0): SpawnState => ({
  seen: new Set(),
  capped: new Set(),
  hotUntil: new Map(),
  floor,
  delays: new Map(),
  startAt: new Map(),
  durs: new Map(),
  nextAt: 0,
  lastEnd: 0,
  now: 0,
  step: SWEEP_STEP_MS,
  dur: SPAWN_MS,
  maxOff: -1
})

export function pace(state: SpawnState, fresh: number): void {
  state.nextAt = Math.min(Math.max(state.now, state.nextAt), state.now + SWEEP_LAG_CAP_MS)
  const room = state.now + SWEEP_LAG_CAP_MS - state.nextAt
  state.step = fresh > 1 ? Math.max(1, Math.min(SWEEP_STEP_MS, room / fresh)) : SWEEP_STEP_MS
  state.dur = Math.max(MIN_BURST_SPAWN_MS, Math.min(SPAWN_MS, Math.round(state.step * FEATHER_WORDS)))
}

function claimDelay(state: SpawnState): number {
  const at = Math.max(state.now, state.nextAt)
  state.nextAt = at + state.step
  return Math.round(at - state.now)
}

function priorTiming(state: SpawnState, off: number): { startAt: number; dur: number } {
  let best = -1
  for (const k of state.startAt.keys()) if (k < off && k > best) best = k
  if (best >= 0) return { startAt: state.startAt.get(best)!, dur: state.durs.get(best) ?? SPAWN_MS }
  return { startAt: state.now - SPAWN_MS, dur: SPAWN_MS }
}

export function delayFor(state: SpawnState, off: number): number {
  const known = state.delays.get(off)
  if (known != null) return known
  if (off < state.maxOff) {
    const prior = priorTiming(state, off)
    const delay = Math.max(0, Math.round(prior.startAt - state.now))
    state.delays.set(off, delay)
    state.startAt.set(off, prior.startAt)
    state.durs.set(off, prior.dur)
    return delay
  }
  state.maxOff = off
  const delay = claimDelay(state)
  const startAt = state.now + delay
  const dur = Math.min(SPAWN_MS, Math.max(state.dur, Math.round(state.lastEnd - startAt)))
  state.lastEnd = Math.max(state.lastEnd, startAt + dur)
  state.delays.set(off, delay)
  state.startAt.set(off, startAt)
  state.durs.set(off, dur)
  return delay
}

export const COLD_AFTER_MS = SPAWN_MS + SWEEP_STEP_MS

export function isCold(state: SpawnState, off: number): boolean {
  if (state.capped.has(off)) return true
  const at = state.startAt.get(off)
  if (at == null) return false
  const dur = state.durs.get(off) ?? SPAWN_MS
  return state.now >= at + dur + SWEEP_STEP_MS
}

function animStyle(delay: number, dur: number): string | undefined {
  const parts = [dur !== SPAWN_MS ? `animation-duration:${dur}ms` : '', delay > 0 ? `animation-delay:${delay}ms` : ''].filter(Boolean)
  return parts.length ? parts.join(';') : undefined
}

export function stampTiming(props: Record<string, unknown>, off: number, delay: number, state: SpawnState): void {
  const dur = state.durs.get(off) ?? SPAWN_MS
  const style = animStyle(delay, dur)
  if (style) props.style = style
  props['data-sa'] = Math.round(state.startAt.get(off) ?? state.now + delay)
  if (dur !== SPAWN_MS) props['data-dur'] = dur
}

export function capSweeps(state: SpawnState, fresh: number): void {
  const flying = [...state.startAt]
    .filter(([off]) => !isCold(state, off))
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
  const over = Math.min(fresh, flying.length + fresh - SWEEP_CAP)
  for (const [off] of flying.slice(0, Math.max(0, over))) state.capped.add(off)
  if (over >= flying.length) state.lastEnd = state.now
}
