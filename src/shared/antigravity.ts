// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asAgentSessionId, type AgentSessionId, type AppSettings, type ModelId, type ThinkingMode } from './protocol'
import { AGY_DEFAULT_MODEL, AGY_PREFIX } from './engines'

export { AGY_PREFIX, AGY_DEFAULT_MODEL, AGY_DEFAULT_THINKING } from './engines'

export function isAgyModel(model: ModelId | undefined): boolean {
  return model?.startsWith(AGY_PREFIX) ?? false
}

export function agyModelId(wireModel: string): ModelId {
  return `${AGY_PREFIX}${wireModel}`
}

export function agyThoughtLevel(thinking: ThinkingMode | undefined): string | undefined {
  return thinking === 'extra' ? 'xhigh' : thinking === 'low' || thinking === 'medium' || thinking === 'high' ? thinking : undefined
}

export function agyWireModel(model: ModelId): string | undefined {
  if (!isAgyModel(model) || model === AGY_DEFAULT_MODEL) return undefined
  return model.slice(AGY_PREFIX.length) || undefined
}

export function agyAgentSessionId(conversationId: string): AgentSessionId {
  return asAgentSessionId(`${AGY_PREFIX}${conversationId}`)
}

export const AGY_ACP_ID_PREFIX = 'acp_'

export function agyConversationId(agentSessionId: string): string {
  const conversationId = agentSessionId.slice(AGY_PREFIX.length)
  if (!agentSessionId.startsWith(AGY_PREFIX) || !conversationId) {
    throw new Error(`Not an Antigravity agent session id: ${agentSessionId}`)
  }
  return conversationId
}

export const AGY_MIN_VERSION = '1.5.30'

const releaseOf = (version: string | undefined): number[] | undefined => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version?.trim() ?? '')
  return m ? m.slice(1).map(Number) : undefined
}

export function agyTooOld(version: string | undefined): boolean {
  const found = releaseOf(version)
  const min = releaseOf(AGY_MIN_VERSION)!
  if (!found) return false
  const at = found.findIndex((n, i) => n !== min[i])
  return at >= 0 && found[at]! < min[at]!
}

export const AGY_INSTALL_CMD = {
  posix: 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
  windows: 'irm https://antigravity.google/cli/install.ps1 | iex',
  commandPrompt: 'curl -fsSL https://antigravity.google/cli/install.cmd -o install.cmd && install.cmd && del install.cmd'
} as const

export const AGY_LOGOUT_CMD = '/logout'
export const AGY_MCP_CMD = '/mcp'
export const AGY_SIGN_OUT_CHECKS_MS: readonly number[] = [3000, 6000, 12_000]

export const AGY_SIGNED_OUT_MESSAGE = 'Antigravity is signed out. Sign in with Google in Settings → Antigravity.'

