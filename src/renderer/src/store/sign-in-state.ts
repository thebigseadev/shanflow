// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionEngineOf } from './context-window'
import type { AgentEngine, AgentEvent, AuthReason, FailureKind } from '@shared/protocol'
import { codexSignInKind, type CodexSignInKind } from '@shared/sign-in-title'
import type { State, ThreadItem } from './types'

export const claudeSignedOut = (s: Pick<State, 'claudeSignedIn' | 'authError'>): boolean =>
  s.claudeSignedIn === false || !!s.authError

export const claudeKeySaved = (s: Pick<State, 'providers'>): boolean => s.providers.some((p) => p.id === 'claude' && p.hasKey)

export const claudeKeyRefused = (s: Pick<State, 'providers'>): boolean =>
  s.providers.some((p) => p.id === 'claude' && p.hasKey && !!p.keyRefused)

export const claudeLoggedIn = (s: Pick<State, 'claudeSignedIn' | 'authError' | 'account'>): boolean =>
  !claudeSignedOut(s) && (s.claudeSignedIn === true || !!s.account.claude?.email)

export const claudePlanUsage = (s: Pick<State, 'providers' | 'planUsage'>): State['planUsage'] => (claudeKeySaved(s) ? undefined : s.planUsage)

export function signInNeed(s: Pick<State, 'engineAuth'>, engine: AgentEngine): 'set-up' | 'sign-in' {
  const state = engine === 'claude' ? undefined : s.engineAuth[engine]?.state
  return state === 'missing' || state === 'unsupported' ? 'set-up' : 'sign-in'
}

export const codexKeyTurnedDown = (s: Pick<State, 'codexKeyRejected' | 'engineAuth'>): boolean =>
  s.engineAuth.codex?.account === 'apiKey' && (s.codexKeyRejected || s.engineAuth.codex.state === 'rejected')

export type SignInCardKind = 'claude' | 'claude-terms' | 'claude-org' | CodexSignInKind | 'agy-google' | 'agy-verify'

type CardKindOf = (reason: AuthReason | undefined, s: Pick<State, 'engineAuth'>) => SignInCardKind | null

const keyTrouble = (reason: AuthReason | undefined): boolean => reason === 'rejected' || reason === 'no-key'

const CARD_KIND: Record<AgentEngine, CardKindOf> = {
  claude: (reason) => (keyTrouble(reason) ? null : reason === 'terms' ? 'claude-terms' : reason === 'org-ended' ? 'claude-org' : 'claude'),
  codex: (reason, s) => codexSignInKind(reason, s.engineAuth.codex?.account === 'apiKey'),
  antigravity: (reason) => (reason === 'verify' ? 'agy-verify' : 'agy-google')
}

export function signInCardKind(engine: AgentEngine, reason: AuthReason | undefined, s: Pick<State, 'engineAuth'>): SignInCardKind | null {
  return CARD_KIND[engine](reason, s)
}

export function liveSignInCard(
  thread: readonly ThreadItem[] | undefined,
  isCard: (reason: AuthReason | undefined) => boolean = () => true,
  failure: FailureKind = 'auth'
): string | null {
  for (const it of [...(thread ?? [])].reverse()) {
    if (it.role === 'user') return null
    if (it.role === 'notice' && it.live && it.notice.kind === 'failed' && it.notice.failure === failure) {
      return isCard(it.notice.authReason) ? it.id : null
    }
  }
  return null
}

export function signInWorked(s: State, sid: string): Partial<State> {
  if (s.codexKeyRejected && sessionEngineOf(s, sid) === 'codex') return { codexKeyRejected: false }
  if (sessionEngineOf(s, sid) !== 'claude' || claudeKeySaved(s)) return {}
  return {
    ...(s.authError ? { authError: null } : {}),
    ...(s.claudeRefused ? { claudeRefused: null } : {})
  }
}

export function signInFailed(s: State, e: Extract<AgentEvent, { type: 'turn.error' }>): Partial<State> {
  const engine = sessionEngineOf(s, e.sessionId)
  if (engine === 'claude' && keyTrouble(e.authReason)) return {}
  if (engine === 'claude' && e.authReason === 'terms') return { claudeRefused: 'terms' }
  if (engine === 'claude') return { claudeSignedIn: false, claudeRefused: e.authReason === 'org-ended' ? 'org-ended' : null }
  if (engine !== 'codex') return {}
  const apiKey = s.engineAuth.codex?.account === 'apiKey'
  return { codexFreshLogin: false, codexKeyRejected: apiKey && e.authReason === 'rejected' }
}
