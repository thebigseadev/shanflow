// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpServerStatus } from './protocol'

export function resolveActiveMcp(configured: string[], sessionDisabled: string[]): string[] {
  const off = new Set(sessionDisabled)
  return configured.filter((name) => !off.has(name))
}

const CONNECTOR_NAME_PREFIX = 'claude.ai '

export function mcpToolPrefix(serverName: string): string {
  let id = serverName.replace(/[^a-zA-Z0-9_-]/g, '_')
  if (serverName.startsWith(CONNECTOR_NAME_PREFIX)) id = id.replace(/_+/g, '_').replace(/^_|_$/g, '')
  return `mcp__${id}__`
}

export const API_INCOMPATIBLE_MCP_TOOLS: readonly string[] = [
  'mcp__gitlab__get_ci_catalog_resource'
]

export function quarantinedMcpTools(configured: string[]): string[] {
  const prefixes = configured.map(mcpToolPrefix)
  return API_INCOMPATIBLE_MCP_TOOLS.filter((tool) => prefixes.some((p) => tool.startsWith(p)))
}

export function deniedMcpTools(configured: string[], sessionDisabled: string[]): string[] {
  const active = new Set(resolveActiveMcp(configured, sessionDisabled))
  return configured.filter((name) => !active.has(name)).map((name) => `${mcpToolPrefix(name)}*`)
}

export type McpDot ='off' | 'connected' | 'failed' | 'needs-auth' | 'connecting' | 'neutral'

export function mcpDotState(
  projectDisabled: boolean,
  live: McpServerStatus['status'] | undefined
): McpDot {
  if (projectDisabled) return 'off'
  if (!live) return 'neutral'
  if (live === 'pending') return 'connecting'
  if (live === 'disabled') return 'off'
  return live
}
