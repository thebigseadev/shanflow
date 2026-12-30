// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ColdWriteRisk } from './cost'
import type { AgentEngine, EngineScope } from './domain'
import type { OpenTerminalResult } from './terminal'

export type McpConfigScope = 'user' | 'local' | 'project'

export interface McpServerInfo {
  name: string
  type: string
  scope: McpConfigScope
  projectDisabled: boolean
  description?: string
  approval?: McpProjectApproval
}

export type McpServerConfig =
  | { type: 'stdio'; command: string; args?: string[]; env?: Record<string, string>; description?: string }
  | { type: 'http' | 'sse'; url: string; headers?: Record<string, string>; description?: string }

export type McpApprovedBy = 'user-setting' | 'organization' | 'until-quit'

export interface McpProjectApproval {
  state: 'pending' | 'approved' | 'rejected'
  by?: McpApprovedBy
}

export interface McpServerFull {
  name: string
  scope: McpConfigScope
  projectDisabled: boolean
  config: McpServerConfig
  approval?: McpProjectApproval
  declaredIn?: string
}

export interface McpServerEdit {
  scope: McpConfigScope
  name: string
  config: McpServerConfig
  before?: { scope: McpConfigScope; name: string }
}

export interface McpServerStatus {
  name: string
  status: 'connected' | 'failed' | 'needs-auth' | 'pending' | 'disabled'
  serverInfo?: { name: string; version: string }
  error?: string
  tools?: {
    name: string
    description?: string
    annotations?: { readOnly?: boolean; destructive?: boolean; openWorld?: boolean }
  }[]
  scope?: string
  source?: string
  config?: { type?: string; url?: string; command?: string; args?: string[]; id?: string; description?: string }
}

export type McpSource = 'user' | 'local' | 'project' | 'plugin' | 'managed' | 'connector' | 'agent'

export type McpServerState =
  | 'not-running'
  | 'starting'
  | 'connected'
  | 'needs-auth'
  | 'failed'
  | 'disabled'
  | 'unknown'
  | 'pending-approval'
  | 'rejected'

export type McpTransport = 'stdio' | 'http' | 'sse' | 'connector'

export type McpSignIn = 'none' | 'oauth' | 'connector'

export interface McpToolView {
  name: string
  description?: string
  readOnly?: boolean
  destructive?: boolean
  orgPolicy?: 'allow' | 'ask' | 'blocked'
  approvalMode?: 'auto' | 'prompt' | 'writes' | 'approve'
}

export type McpDisableTier = 'session' | 'project' | 'everywhere'

export interface McpServerView {
  name: string
  description?: string
  toolPrefix?: string
  source: McpSource
  engineSource: string
  transport: McpTransport
  state: McpServerState
  error?: string
  signIn: McpSignIn
  editable: boolean
  toggleable: boolean
  toggleBlocked?: 'project-file' | 'managed'
  disabledBy?: McpDisableTier
  approvedBy?: McpApprovedBy
  declaredIn?: string
  runs?: { command: string; args?: string[] } | { url: string }
  plugin?: string
  tools: McpToolView[]
}

export interface McpCapabilities {
  hasProjectApproval: boolean
  pushesStatus: boolean
  connectorKind: 'claude.ai' | 'chatgpt-apps' | null
  toggleApplies: 'live' | 'nextOpen'
  disableTiers: McpDisableTier[]
  signOut: boolean
  addServer: boolean
  testConnection: boolean
}

export type ClaudeAuthWithoutConnectors = 'api-key' | 'bedrock' | 'vertex' | 'cloud'

export type AuthWithoutConnectors = ClaudeAuthWithoutConnectors | 'provider'

export type McpRosterRead = 'cached'

export interface McpRoster {
  engine: AgentEngine
  capabilities: McpCapabilities
  freshness: 'live' | 'roster-handle' | 'config-only'
  servers: McpServerView[]
  connectors?: 'off' | AuthWithoutConnectors | 'unreadable'
}

export type McpAuthOutcome =
  | { kind: 'signed-in'; newSessionsOnly?: true }
  | { kind: 'signed-out' }
  | { kind: 'use-terminal' }
  | { kind: 'failed'; error?: string; reason?: 'needs-https' }

export interface McpCatalogInput {
  name: string
  required: boolean
  value: string
}

export interface McpCatalogEntry {
  id: string
  key: string
  name: string
  publisher: string
  desc: string
  version: string
  link?: string
  transport: 'stdio' | 'sse' | 'http'
  url?: string
  command?: string
  args?: string[]
  inputs: McpCatalogInput[]
  placeholders: string[]
  needsInput: boolean
}

export interface McpApi {
  setProjectMcpServerEnabled(projectId: string, name: string, enabled: boolean, scope?: EngineScope): Promise<void>
  listMcpServerConfigs(projectId: string): Promise<McpServerFull[]>
  saveMcpServer(projectId: string, edit: McpServerEdit): Promise<void>
  removeMcpServer(projectId: string, scope: McpConfigScope, name: string): Promise<void>
  setMcpServerApproval(projectId: string, name: string, approved: boolean): Promise<void>
  mcpMoveNotice(projectId: string): Promise<string[]>
  dismissMcpMoveNotice(projectId: string): Promise<void>
  listMcpCatalog(query?: string): Promise<McpCatalogEntry[]>
  mcpRoster(projectId: string, scope?: EngineScope, read?: McpRosterRead): Promise<McpRoster>
  codexMcpRoster(projectId: string): Promise<McpRoster | null>
  engineMcpServer(engine: AgentEngine, name: string): Promise<McpServerConfig | null>
  saveEngineMcpServer(engine: AgentEngine, name: string, config: McpServerConfig, before?: string): Promise<void>
  removeEngineMcpServer(engine: AgentEngine, name: string): Promise<void>
  reconnectMcpServer(sessionId: string, name: string): Promise<McpServerStatus | null>
  signInMcpServer(projectId: string, name: string, scope?: EngineScope): Promise<McpAuthOutcome>
  signOutMcpServer(projectId: string, name: string): Promise<McpAuthOutcome>
  reconnectProjectMcpServer(projectId: string, name: string): Promise<McpServerStatus | null>
  openClaudeMcpTerminal(projectId: string, name: string, verb: 'login' | 'logout'): Promise<OpenTerminalResult>
  predictColdWrite(sessionId: string): Promise<ColdWriteRisk>
  testMcpServer(projectId: string, scope: McpConfigScope, name: string): Promise<McpServerStatus>
}
