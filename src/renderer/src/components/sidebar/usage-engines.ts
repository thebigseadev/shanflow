// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, ExternalEngine } from '@shared/protocol'
import { useStore } from '../../store'
import type { State } from '../../store/types'
import { pillEngine } from '../composer/engine-models'
import { useNow } from '../lib/useNow'
import { limitRows, planRows, reachedNote, readingAge, type LimitRow } from './limit-rows'
import { useEngineLimits } from './useEngineLimits'
import { usePlanUsage } from './usePlanUsage'

export interface UsageEngine {
  engine: AgentEngine
  rows: LimitRow[]
  note?: string[] | undefined
  age?: string | undefined
}

export interface UsageEngines {
  engines: UsageEngine[]
  selected: AgentEngine
  multi: boolean
}

const shown = (s: State, engine: ExternalEngine): boolean => {
  const state = s.engineAuth[engine]?.state ?? 'unknown'
  return state === 'ready' || (state === 'unknown' && !!s.engineLimits[engine])
}

export function useUsageEngines(planOpen: boolean): UsageEngines {
  const plan = usePlanUsage(planOpen)
  const codexShown = useStore((s) => shown(s, 'codex'))
  const { limits: codexLimits } = useEngineLimits('codex', codexShown && planOpen)
  const agyShown = useStore((s) => shown(s, 'antigravity'))
  const { limits: agyLimits } = useEngineLimits('antigravity', agyShown && planOpen)
  const selected = useStore(pillEngine)
  const now = useNow(!!(plan ?? codexLimits ?? agyLimits))
  const claude: UsageEngine = {
    engine: 'claude',
    rows: plan ? planRows(plan, now) : [],
    age: readingAge(plan?.readAt, now)
  }
  const codex: UsageEngine = codexShown
    ? { engine: 'codex', rows: limitRows(codexLimits, now), note: reachedNote(codexLimits, now), age: readingAge(codexLimits?.at, now) }
    : { engine: 'codex', rows: [] }
  const antigravity: UsageEngine = agyShown
    ? { engine: 'antigravity', rows: limitRows(agyLimits, now), note: reachedNote(agyLimits, now), age: readingAge(agyLimits?.at, now) }
    : { engine: 'antigravity', rows: [] }
  const engines = [claude, codex, antigravity].filter((e) => e.rows.length > 0)
  return { engines, selected, multi: engines.length > 1 }
}
