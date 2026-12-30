// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MessageKey } from './i18n'
import { asAgentSessionId, type AgentSessionId, type EngineAuth, type EngineSkill, type ExternalEngine, type ModelId, type Session } from './protocol'
import { CODEX_DEFAULT_MODEL, CODEX_PREFIX, sessionEngine } from './engines'

export {
  CODEX_PREFIX,
  CODEX_DEFAULT_MODEL,
  CODEX_DEFAULT_THINKING,
  ENGINE_NAME,
  modelEngine,
  sessionEngine
} from './engines'

type EngineFacts = Pick<Session, 'engine' | 'agentSessionId'>

export function isCodexModel(model: ModelId | undefined): boolean {
  return model?.startsWith(CODEX_PREFIX) ?? false
}

export function codexModelId(wireModel: string): ModelId {
  return `${CODEX_PREFIX}${wireModel}`
}

export function codexWireModel(model: ModelId): string | undefined {
  if (!isCodexModel(model) || model === CODEX_DEFAULT_MODEL) return undefined
  return model.slice(CODEX_PREFIX.length) || undefined
}

export function codexSkillOn(skill: EngineSkill, projectOff: readonly string[]): boolean {
  return skill.enabled && !projectOff.includes(skill.path)
}

export function isCodexAgentSessionId(id: string | undefined): boolean {
  return id?.startsWith(CODEX_PREFIX) ?? false
}

export function codexAgentSessionId(threadId: string): AgentSessionId {
  return asAgentSessionId(`${CODEX_PREFIX}${threadId}`)
}

export function codexThreadId(agentSessionId: string): string {
  const threadId = agentSessionId.slice(CODEX_PREFIX.length)
  if (!isCodexAgentSessionId(agentSessionId) || !threadId) {
    throw new Error(`Not a Codex agent session id: ${agentSessionId}`)
  }
  return threadId
}

export function isCodexSession(s: EngineFacts): boolean {
  return sessionEngine(s) === 'codex'
}

export function enginesMixed(auth: Partial<Record<ExternalEngine, Pick<EngineAuth, 'state'>>>): boolean {
  return Object.values(auth).some((a) => a?.state === 'ready')
}

export const CODEX_SIGNED_OUT_MESSAGE = 'Codex is signed out. Sign in from Settings › Codex, then try again.'
export const CODEX_TOO_LARGE_MESSAGE = 'This conversation is too large for Codex. Start a new session to keep working.'
export const CODEX_BUSY_ELSEWHERE_MESSAGE =
  'Codex is still using this conversation in another app or a terminal. Quit it there, wait a minute, then try again.'
export const CODEX_LOGIN_EXPIRED_MESSAGE = 'Codex’s sign-in expired. Sign in from Settings › Codex, then try again.'
export const CODEX_CREDENTIALS_REJECTED_MESSAGE =
  'Codex’s sign-in was turned down. Sign in from Settings › Codex, or fix the model provider’s credentials in your Codex config, then try again.'

const SIGN_IN_LINES: ReadonlyArray<[line: string, key: MessageKey]> = [
  [CODEX_SIGNED_OUT_MESSAGE, 'thread.notice.codexSignedOut'],
  [CODEX_LOGIN_EXPIRED_MESSAGE, 'thread.notice.codexExpired'],
  [CODEX_CREDENTIALS_REJECTED_MESSAGE, 'thread.notice.codexTurnedDown']
]

export const firstSentence = (line: string): string => line.slice(0, line.indexOf('. ') + 1) || line

export function codexSignInLine(text: string, t: (key: MessageKey) => string): string | undefined {
  for (const [line, key] of SIGN_IN_LINES) {
    if (text.startsWith(line)) return t(key) + text.slice(line.length)
    if (text === firstSentence(line)) return firstSentence(t(key))
  }
  return undefined
}
