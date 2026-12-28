// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpCapabilities, McpServerFull, McpServerView, McpSource } from '@shared/protocol'
import { connectorsActHere } from './mcp-list-copy'
import type { RowLocal } from './useMcpRoster'

export const undecided = (s: Pick<McpServerFull, 'approval'>): boolean => !!s.approval && s.approval.state !== 'approved'

const rowState = (row: McpServerView, l: RowLocal) => l.state ?? row.state

export const isOn = (row: McpServerView, l: RowLocal): boolean => rowState(row, l) !== 'disabled'

export const undecidedRow = (row: McpServerView): boolean => row.state === 'pending-approval' || row.state === 'rejected'

export const signsInHere = (row: McpServerView, kind: McpCapabilities['connectorKind']): boolean =>
  row.signIn === 'oauth' || (row.signIn === 'connector' && connectorsActHere(kind))

const OWN: ReadonlySet<McpSource> = new Set(['user', 'local', 'project'])

export const isOwn = (row: McpServerView): boolean => OWN.has(row.source)

export const isRemote = (row: McpServerView): boolean => !!row.runs && 'url' in row.runs

export const runsText = (row: McpServerView): string | undefined =>
  row.runs && ('url' in row.runs ? row.runs.url : [row.runs.command, ...(row.runs.args ?? [])].join(' '))

export const rowPlugin = (row: McpServerView): string | undefined => row.plugin ?? pluginOf(row).plugin

export function pluginOf(row: McpServerView): { plugin?: string; name: string } {
  const parts = row.name.split(':')
  return parts[0] === 'plugin' && parts.length >= 3 ? { plugin: parts[1]!, name: parts.slice(2).join(':') } : { name: row.name }
}
