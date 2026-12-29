// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ENGINE_NAME } from '@shared/codex'
import type {
  AgentEngine,
  AuthWithoutConnectors,
  McpCapabilities,
  McpRoster,
  McpServerState,
  McpServerView,
  McpSource
} from '@shared/protocol'
import type { MessageKey } from '@shared/i18n'
import { getT } from '../../i18n'
import { textRecord } from '../../i18n/lazy'

export type ConnectorKind = NonNullable<McpCapabilities['connectorKind']>

export const CONNECTORS: Record<ConnectorKind, { title: string; owner: string }> = {
  'claude.ai': textRecord({ title: 'settings.mcp.connectors.claude.title', owner: 'settings.mcp.connectors.claude.owner' }),
  'chatgpt-apps': textRecord({ title: 'settings.mcp.connectors.chatgpt.title', owner: 'settings.mcp.connectors.chatgpt.owner' })
}

export const connectorsActHere = (kind: McpCapabilities['connectorKind']): boolean => kind === 'chatgpt-apps'

export const BROWSE_CHATGPT_APPS = Object.assign(textRecord({ label: 'settings.mcp.browseChatgptApps' }), {
  url: 'https://chatgpt.com/#settings/Connectors'
})

export const PROJECT_FILE: Record<AgentEngine, string> = { claude: '.mcp.json', codex: '.codex/config.toml', antigravity: '' }

export const USER_FILE: Record<AgentEngine, string> = Object.assign(textRecord({ antigravity: 'settings.mcp.agyUserFile' }), {
  claude: '~/.claude.json',
  codex: '~/.codex/config.toml'
})

export function managedBy(row: McpServerView, engine: AgentEngine, kind: McpCapabilities['connectorKind']): string {
  if (row.source === 'connector' && kind) return CONNECTORS[kind].owner
  if (row.source === 'project') return PROJECT_FILE[engine]
  if (row.source === 'managed') return getT()('composer.mcp.src.org')
  return row.source === 'plugin' ? getT()('composer.mcp.src.plugin') : USER_FILE[engine]
}

export function everywhereReach({ engine, capabilities }: Pick<McpRoster, 'engine' | 'capabilities'>): string | undefined {
  if (!capabilities.disableTiers.includes('everywhere')) return undefined
  const key = capabilities.toggleApplies === 'nextOpen' ? 'settings.mcp.everywhereNextOpen' : 'settings.mcp.everywhere'
  return getT()(key, { engine: ENGINE_NAME[engine] })
}

export const PROJECT_FILE_BLOCKED: Partial<Record<AgentEngine, string>> = textRecord({ codex: 'settings.mcp.projectFileBlocked' })

export const STATE_TEXT: Record<McpServerState, string> = textRecord({
  connected: 'settings.mcp.state.connected',
  starting: 'settings.mcp.state.starting',
  'not-running': 'settings.mcp.state.notRunning',
  disabled: 'settings.off',
  'needs-auth': 'settings.mcp.state.needsAuth',
  failed: 'settings.mcp.state.failed',
  unknown: 'settings.mcp.state.unknown',
  'pending-approval': 'settings.mcp.state.pending',
  rejected: 'settings.mcp.state.rejected'
})

export const neverReported = (engine: AgentEngine, state: McpServerState): boolean => engine === 'antigravity' && state === 'unknown'

export type McpMark = 'ok' | 'bad' | 'auth' | 'off' | 'unk' | 'wait' | 'rej' | 'start'

export const MARK: Record<McpServerState, McpMark> = {
  connected: 'ok',
  starting: 'start',
  'not-running': 'off',
  disabled: 'off',
  'needs-auth': 'auth',
  failed: 'bad',
  unknown: 'unk',
  'pending-approval': 'wait',
  rejected: 'rej'
}

export const SIGN_IN: Record<AgentEngine, string> = textRecord({ claude: 'settings.mcp.signIn', codex: 'settings.connectOut', antigravity: 'settings.mcp.signIn' })

export const READ_ONLY: Partial<Record<McpSource, string>> = textRecord({ managed: 'settings.mcp.readOnlyManaged' })

const VIA: Record<AuthWithoutConnectors, MessageKey> = {
  'api-key': 'settings.mcp.via.apiKey',
  bedrock: 'settings.mcp.via.bedrock',
  vertex: 'settings.mcp.via.vertex',
  cloud: 'settings.mcp.via.cloud',
  provider: 'settings.mcp.via.provider'
}

const ABSENT: Record<ConnectorKind, MessageKey> = {
  'claude.ai': 'settings.mcp.absent.claude',
  'chatgpt-apps': 'settings.mcp.absent.chatgpt'
}

export function connectorsAbsentWhy(kind: ConnectorKind, why: AuthWithoutConnectors | 'unreadable'): string {
  const t = getT()
  return why === 'unreadable' ? t('settings.mcp.unreadable', { what: CONNECTORS[kind].title }) : t(ABSENT[kind], { via: t(VIA[why]) })
}

export function checkedAgo(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000)
  return min < 1 ? getT()('settings.mcp.justNow') : getT()('settings.mcp.minAgo', { min })
}
