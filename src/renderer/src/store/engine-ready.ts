// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, EngineAuth, ExternalEngine } from '@shared/protocol'
import { ENGINE_IDS, EXTERNAL_ENGINES, modelEngine } from '@shared/engines'
import type { State } from './types'
import { claudeKeySaved, claudeLoggedIn, claudeSignedOut } from './sign-in-state'

type ReadyState = Pick<State, 'claudeSignedIn' | 'authError' | 'account' | 'engineAuth' | 'providers'>
export type TileState = Pick<State, 'claudeSignedIn' | 'authError' | 'claudeCodeInstalled' | 'engineAuth' | 'supportedModels' | 'providers'>

const claudeReady = (s: ReadyState): boolean => claudeKeySaved(s) || claudeLoggedIn(s)

export function readyEngines(s: ReadyState): AgentEngine[] {
  return [...(claudeReady(s) ? (['claude'] as const) : []), ...EXTERNAL_ENGINES.filter((e) => s.engineAuth[e]?.state === 'ready')]
}

export type KnownAuth = Partial<Record<ExternalEngine, Pick<EngineAuth, 'state'>>>

const READY: Pick<EngineAuth, 'state'> = { state: 'ready' }

export function lastKnownAuth(s: Pick<State, 'engineAuth' | 'engineWasReady'>): KnownAuth {
  const known: KnownAuth = { ...s.engineAuth }
  for (const e of EXTERNAL_ENGINES) if (s.engineWasReady[e] && (known[e]?.state ?? 'unknown') === 'unknown') known[e] = READY
  return known
}

export type EngineNeed = 'add' | 'sign-in'

export function engineNeed(s: TileState, engine: AgentEngine): EngineNeed | null {
  if (engine === 'claude') return claudeSignedOut(s) && !claudeKeySaved(s) ? (s.claudeCodeInstalled ? 'sign-in' : 'add') : null
  const auth = s.engineAuth[engine]
  if (auth?.state === 'missing') return 'add'
  return auth?.state === 'signed-out' || (auth?.state === 'rejected' && auth.account !== 'apiKey') ? 'sign-in' : null
}

const externalTile = (s: TileState, engine: ExternalEngine): boolean =>
  s.engineAuth[engine] ? !engineNeed(s, engine) : s.supportedModels.some((m) => modelEngine(m.value) === engine)

export function tileEngines(s: TileState): AgentEngine[] {
  return [...(engineNeed(s, 'claude') ? [] : (['claude'] as const)), ...EXTERNAL_ENGINES.filter((e) => externalTile(s, e))]
}

export function untiledEngines(s: TileState): Partial<Record<AgentEngine, EngineNeed>> {
  const needs: Partial<Record<AgentEngine, EngineNeed>> = {}
  for (const e of ENGINE_IDS) {
    const need = engineNeed(s, e)
    if (need) needs[e] = need
  }
  return needs
}
