// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  McpCapabilities,
  McpProjectApproval,
  McpRoster,
  McpServerConfig,
  McpServerState,
  McpServerStatus,
  McpServerView,
  McpSignIn,
  McpSource,
  McpToolView,
  McpTransport
} from '@shared/protocol'
import { mcpToolPrefix } from '@shared/mcp'
import { mainT } from '../i18n/main-translator'
import type { McpApproval } from '../ports'
import { approvedByOf, projectApproval } from './project-approval'

export const CLAUDE_MCP_CAPABILITIES: McpCapabilities = {
  hasProjectApproval: true,
  pushesStatus: false,
  connectorKind: 'claude.ai',
  toggleApplies: 'live',
  disableTiers: ['session', 'project'],
  signOut: true,
  addServer: true,
  testConnection: true
}

export interface ConfigServerDecl {
  name: string
  config: McpServerConfig
  projectDisabled?: boolean
}

export interface ProjectServerDecl extends ConfigServerDecl {
  declaredIn?: string
}

export interface OwnServerDecl extends ConfigServerDecl {
  scope: 'user' | 'local'
}

export interface ClaudeRosterInput {
  live: McpServerStatus[] | null
  projectServers?: ProjectServerDecl[]
  ownServers?: OwnServerDecl[]
  connectors?: McpRoster['connectors']
  approval?: McpApproval
  sessionDisabled?: string[]
  fromRosterHandle?: boolean
}

const SOURCE: Record<string, McpSource> = {
  user: 'user',
  local: 'local',
  project: 'project',
  claudeai: 'connector',
  managed: 'managed',
  enterprise: 'managed',
  plugin: 'plugin',
  agent: 'agent'
}

const STATE: Record<McpServerStatus['status'], McpServerState> = {
  connected: 'connected',
  failed: 'failed',
  'needs-auth': 'needs-auth',
  pending: 'starting',
  disabled: 'disabled'
}

function engineSource(s: McpServerStatus): string {
  if (s.source === 'plugin' || s.name.startsWith('plugin:')) return 'plugin'
  return s.scope ?? s.source ?? 'unknown'
}

function transportOf(type: string | undefined, hasUrl: boolean): McpTransport {
  if (type === 'claudeai-proxy') return 'connector'
  if (type === 'http' || type === 'sse' || type === 'stdio') return type
  return hasUrl ? 'http' : 'stdio'
}

function signInOf(transport: McpTransport): McpSignIn {
  if (transport === 'connector') return 'connector'
  return transport === 'stdio' ? 'none' : 'oauth'
}

function displayUrl(raw: string): string | undefined {
  try {
    const u = new URL(raw)
    return u.origin + (u.pathname === '/' ? '' : u.pathname)
  } catch {
    return undefined
  }
}

function runsOf(cfg: McpServerStatus['config'], transport: McpTransport): McpServerView['runs'] {
  if (!cfg || transport === 'connector') return undefined
  if (cfg.url) {
    const url = displayUrl(cfg.url)
    return url ? { url } : undefined
  }
  if (cfg.command) return cfg.args?.length ? { command: cfg.command, args: cfg.args } : { command: cfg.command }
  return undefined
}

function toolView(t: NonNullable<McpServerStatus['tools']>[number]): McpToolView {
  return {
    name: t.name,
    ...(t.description ? { description: t.description } : {}),
    ...(t.annotations?.readOnly ? { readOnly: true } : {}),
    ...(t.annotations?.destructive ? { destructive: true } : {})
  }
}

const ABSENT_STATE: Record<McpProjectApproval['state'], McpServerState> = {
  pending: 'pending-approval',
  approved: 'not-running',
  rejected: 'rejected'
}

const HELD_UNTIL_TRUSTED = /didn't start: this folder isn't trusted here/

const errorOf = ({ error }: McpServerStatus, source: McpSource): string | undefined =>
  source === 'plugin' && error && HELD_UNTIL_TRUSTED.test(error) ? mainT().t('main.mcp.pluginWaitsForTrust') : error

function fromLive(s: McpServerStatus, sessionOff: ReadonlySet<string>, approval: McpApproval | undefined): McpServerView {
  const raw = engineSource(s)
  const source = SOURCE[raw] ?? 'user'
  const transport = transportOf(s.config?.type, !!s.config?.url)
  const offBySession = sessionOff.has(s.name) && s.status !== 'disabled'
  const managed = source === 'managed'
  const runs = runsOf(s.config, transport)
  const error = errorOf(s, source)
  const approvedBy = source === 'project' ? approvedByOf(s.name, approval) : undefined
  return {
    name: s.name,
    ...(s.config?.description ? { description: s.config.description } : {}),
    toolPrefix: mcpToolPrefix(s.name),
    source,
    engineSource: raw,
    transport,
    state: offBySession ? 'disabled' : STATE[s.status],
    ...(error ? { error } : {}),
    signIn: signInOf(transport),
    editable: source === 'user' || source === 'local' || source === 'project',
    toggleable: !managed,
    ...(managed ? { toggleBlocked: 'managed' as const } : {}),
    ...(s.status === 'disabled' ? { disabledBy: 'project' as const } : offBySession ? { disabledBy: 'session' as const } : {}),
    ...(approvedBy ? { approvedBy } : {}),
    ...(runs ? { runs } : {}),
    tools: (s.tools ?? []).map(toolView)
  }
}

function absentServer(decl: ConfigServerDecl, source: McpSource, state: McpServerState): McpServerView {
  const cfg = decl.config
  const transport = transportOf(cfg.type, cfg.type !== 'stdio')
  const runs = runsOf(
    cfg.type === 'stdio' ? { command: cfg.command, ...(cfg.args ? { args: cfg.args } : {}) } : { url: cfg.url },
    transport
  )
  const off = state === 'disabled'
  return {
    name: decl.name,
    ...(cfg.description ? { description: cfg.description } : {}),
    toolPrefix: mcpToolPrefix(decl.name),
    source,
    engineSource: source,
    transport,
    state,
    signIn: signInOf(transport),
    editable: true,
    toggleable: off || state === 'not-running',
    ...(off ? { disabledBy: 'project' as const } : {}),
    ...(runs ? { runs } : {}),
    tools: []
  }
}

function absentProjectServer(decl: ProjectServerDecl, approval: ClaudeRosterInput['approval']): McpServerView {
  const { state: decided, by: approvedBy } = projectApproval(decl.name, approval)
  const state = decided === 'approved' && decl.projectDisabled ? 'disabled' : ABSENT_STATE[decided]
  return {
    ...absentServer(decl, 'project', state),
    editable: !decl.declaredIn,
    ...(approvedBy ? { approvedBy } : {}),
    ...(decl.declaredIn ? { declaredIn: decl.declaredIn } : {})
  }
}

function markInherited(view: McpServerView, decls: ProjectServerDecl[]): McpServerView {
  const declaredIn = view.source === 'project' ? decls.find((d) => d.name === view.name)?.declaredIn : undefined
  return declaredIn ? { ...view, editable: false, declaredIn } : view
}

export function claudeRoster(input: ClaudeRosterInput): McpRoster {
  const sessionOff = new Set(input.sessionDisabled ?? [])
  const descriptions = new Map([...(input.projectServers ?? []), ...(input.ownServers ?? [])].map((s) => [s.name, s.config.description]))
  const listed = (input.live ?? []).map((s) => {
    const view = fromLive(s, sessionOff, input.approval)
    const description = descriptions.get(s.name)
    return markInherited({ ...view, ...(description ? { description } : {}) }, input.projectServers ?? [])
  })
  const shown = input.connectors === 'api-key' ? listed.filter((s) => s.source !== 'connector') : listed
  const seen = new Set(listed.map((s) => s.name))
  const absent = [
    ...(input.projectServers ?? []).filter((d) => !seen.has(d.name)).map((d) => absentProjectServer(d, input.approval)),
    ...(input.ownServers ?? [])
      .filter((d) => !seen.has(d.name))
      .map((d) => absentServer(d, d.scope, d.projectDisabled ? 'disabled' : 'not-running'))
  ]
  return {
    engine: 'claude',
    capabilities: CLAUDE_MCP_CAPABILITIES,
    freshness: input.live === null ? 'config-only' : input.fromRosterHandle ? 'roster-handle' : 'live',
    servers: [...shown, ...absent.sort((a, b) => a.name.localeCompare(b.name))],
    ...(input.connectors ? { connectors: input.connectors } : {})
  }
}
