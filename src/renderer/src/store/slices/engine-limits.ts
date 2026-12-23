// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineLimits, ExternalEngine } from '@shared/protocol'
import type { EventHandlers, Slice, StoreSet } from './kit'
import { readRecord } from '../saved-record'
import { trace } from '../../components/lib/trace'

const api = window.api
const log = trace('store')
const evlog = trace('event')

export interface EngineLimitsSlice {
  engineLimits: Partial<Record<ExternalEngine, EngineLimits | null>>
  loadEngineLimits(engine: ExternalEngine): Promise<void>
}

type Saved = EngineLimitsSlice['engineLimits']

const KEY = 'engineLimits'

const storeLimits = (set: StoreSet, engine: ExternalEngine, limits: EngineLimits | null | undefined): void => {
  if (limits === undefined) return
  set((s) => ({ engineLimits: { ...s.engineLimits, [engine]: limits } }))
  localStorage.setItem(KEY, JSON.stringify({ ...readRecord<Saved>(KEY), [engine]: limits }))
}

export const createEngineLimitsSlice: Slice<EngineLimitsSlice> = (set) => ({
  engineLimits: readRecord<Saved>(KEY),

  loadEngineLimits: async (engine) => {
    try {
      storeLimits(set, engine, await api.getEngineLimits(engine))
    } catch (err) {
      log.warn('getEngineLimits-failed', { engine, err: String(err) })
    }
  }
})

export const engineLimitsEvents: EventHandlers<'engine.limits'> = {
  'engine.limits': (set, _get, e) => {
    evlog('engine.limits', { engine: e.limits.engine, windows: e.limits.windows.length, reached: !!e.limits.reached })
    storeLimits(set, e.limits.engine, e.limits)
  }
}
