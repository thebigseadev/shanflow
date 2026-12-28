// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { FILES_WITH_CHANGES } from '@shared/card-values'
import type { DangerKind, RequestedAccess } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { EngineApproval, McpElicitationRequest, ToolPermissionRequest } from '../ports'
import { shellDanger } from '../tool-danger'
import { accessOf, hasFileSystem, isRecord, mcpParams, networkOnly, onceOnly, relativeCwd } from './approval-facts'
import { changedPaths, fileDiff } from './cards'
import type { ItemIndex, McpCallRef } from './item-index'
import { shellNamed, unwrapShell } from './shell-wrap'
import type { ServerRequest } from './server/protocol/ServerRequest'
import type { CommandExecutionRequestApprovalParams } from './server/protocol/v2/CommandExecutionRequestApprovalParams'
import type { McpServerElicitationRequestParams } from './server/protocol/v2/McpServerElicitationRequestParams'
import type { NetworkApprovalContext } from './server/protocol/v2/NetworkApprovalContext'
import type { RequestPermissionProfile } from './server/protocol/v2/RequestPermissionProfile'

const log = logger('codex/approvals')

export type ApprovalRequest = Extract<
  ServerRequest,
  {
    method:
      | 'item/commandExecution/requestApproval'
      | 'item/fileChange/requestApproval'
      | 'item/permissions/requestApproval'
      | 'mcpServer/elicitation/request'
  }
>
type RequestOf<M extends ApprovalRequest['method']> = Extract<ApprovalRequest, { method: M }>
export type ElicitationRequest = RequestOf<'mcpServer/elicitation/request'>

export interface MapCtx {
  readonly cwd: string
  readonly rootThreadId: string | undefined
  readonly items: ItemIndex
}

export type MappedApproval = Omit<ToolPermissionRequest, 'signal'>
type Fields = Omit<MappedApproval, 'agentId'>

const MAX_SUMMARY = 120

const clipLine = (text: string): string => (text.length > MAX_SUMMARY ? `${text.slice(0, MAX_SUMMARY - 1)}…` : text)

function opt<K extends string, V>(key: K, value: V | null | undefined): { [P in K]?: V } {
  return value === null || value === undefined ? {} : ({ [key]: value } as { [P in K]?: V })
}

export function isMcpToolApproval(p: McpServerElicitationRequestParams): boolean {
  return isRecord(p._meta) && p._meta.codex_approval_kind === 'mcp_tool_call'
}

export function toApproval(req: ApprovalRequest, ctx: MapCtx): MappedApproval | undefined {
  const fields = fieldsOf(req, ctx)
  if (fields === undefined) return undefined
  const threadId = req.params.threadId
  const child = ctx.rootThreadId !== undefined && threadId !== ctx.rootThreadId
  return { ...fields, ...(child ? { agentId: threadId } : {}) }
}

function fieldsOf(req: ApprovalRequest, ctx: MapCtx): Fields | undefined {
  switch (req.method) {
    case 'item/commandExecution/requestApproval':
      return commandFields(req, ctx)
    case 'item/fileChange/requestApproval':
      return fileChangeFields(req, ctx)
    case 'item/permissions/requestApproval':
      return permissionsFields(req, ctx)
    case 'mcpServer/elicitation/request':
      return mcpFields(req, ctx)
  }
}

const hasAdditionalPermissions = (p: object): boolean =>
  'additionalPermissions' in p && p.additionalPermissions !== null && p.additionalPermissions !== undefined

function shownCommand(p: CommandExecutionRequestApprovalParams): string {
  return p.command ? unwrapShell(p.command) : (p.commandActions?.[0]?.command ?? '')
}

function commandFields(req: RequestOf<'item/commandExecution/requestApproval'>, ctx: MapCtx): Fields | undefined {
  const p = req.params
  if (hasAdditionalPermissions(p)) {
    log.info(`command approval ${String(req.id)} carries additionalPermissions: declined without a card`)
    return undefined
  }
  if (p.networkApprovalContext) return networkFields(p, p.networkApprovalContext)
  const command = shownCommand(p)
  const shell = shellNamed(p.command ?? '')
  const stdin = p.kind === 'writeStdin'
  const once = onceOnly(p)
  return {
    toolName: 'codex:command',
    input: { command },
    ...opt('danger', shellDanger(command, shell)),
    ...opt('cwd', p.cwd ? resolve(ctx.cwd, p.cwd) : undefined),
    toolUseId: p.approvalId ?? p.itemId,
    approval: {
      approvalKind: 'command',
      summary: clipLine(stdin ? `Input to $ ${command}` : `$ ${command}`),
      detail: `$ ${command}`,
      ...(stdin ? { stdin: true } : {}),
      ...opt('shell', shell),
      ...opt('cwd', p.cwd ? relativeCwd(p.cwd, ctx.cwd) : undefined),
      ...opt('reason', p.reason),
      ...(once ? { canTurn: false, canSession: false } : {})
    }
  }
}

function networkFields(p: CommandExecutionRequestApprovalParams, net: NetworkApprovalContext): Fields {
  return {
    toolName: 'codex:network',
    input: { host: net.host, protocol: net.protocol },
    toolUseId: p.approvalId ?? p.itemId,
    approval: {
      approvalKind: 'network',
      summary: clipLine(`Network · ${net.host}`),
      detail: `${net.protocol}://${net.host}`,
      network: { host: net.host, protocol: net.protocol },
      ...opt('reason', p.reason)
    }
  }
}

function fileChangeFields(req: RequestOf<'item/fileChange/requestApproval'>, ctx: MapCtx): Fields {
  const p = req.params
  const changes = ctx.items.fileChanges(p.threadId, p.itemId) ?? []
  const files = changes.map((change, i) => {
    const file = fileDiff(change, ctx.cwd)
    return i < FILES_WITH_CHANGES ? file : { ...file, hunks: [] }
  })
  const paths = files.slice(0, FILES_WITH_CHANGES).map((f) => f.path)
  const more = files.length - paths.length
  const deletes = changes.some((change) => change.kind.type === 'delete')
  const onlyDeletes = deletes && changes.every((change) => change.kind.type === 'delete')
  const count = changes.length
  return {
    toolName: 'codex:fileChange',
    input: { paths: changes.flatMap((change) => changedPaths(change, ctx.cwd)) },
    ...(deletes ? { danger: 'deletes-files' as const } : {}),
    ...(onlyDeletes ? { deletes: changes.map((change) => resolve(ctx.cwd, change.path)) } : {}),
    toolUseId: p.itemId,
    approval: {
      approvalKind: 'fileChange',
      summary: count ? `Edit ${count} file${count === 1 ? '' : 's'}` : 'Edit files',
      detail: paths.length ? [...paths, ...(more > 0 ? [`+${more} more`] : [])].join(', ') : 'file changes',
      ...(files.length ? { files } : {}),
      fileCount: count,
      ...opt('grantRoot', p.grantRoot),
      ...opt('reason', p.reason)
    }
  }
}

function accessLine(access: RequestedAccess): string {
  const parts = [
    access.read && `read ${access.read.join(', ')}`,
    access.write && `write ${access.write.join(', ')}`,
    access.deny && `no access ${access.deny.join(', ')}`
  ]
  return parts.filter((part) => part !== undefined).join('; ')
}

interface PermissionsGrant {
  input: Record<string, unknown>
  danger?: DangerKind
  facts: Omit<EngineApproval, 'approvalKind'>
}

function permissionsGrant(profile: RequestPermissionProfile, cwd: string): PermissionsGrant | undefined {
  if (networkOnly(profile)) {
    return {
      input: profile,
      facts: { summary: 'Network access', detail: 'network: any host', access: { network: true }, canSession: false }
    }
  }
  const fs = profile.fileSystem
  if (!hasFileSystem(fs)) return undefined
  const { access, danger } = accessOf(fs, profile.network?.enabled === true, cwd)
  return {
    input: { fileSystem: fs },
    ...opt('danger', danger),
    facts: { summary: 'More access', detail: accessLine(access), access }
  }
}

function permissionsFields(req: RequestOf<'item/permissions/requestApproval'>, ctx: MapCtx): Fields | undefined {
  const p = req.params
  const grant = permissionsGrant(p.permissions, ctx.cwd)
  if (grant === undefined) {
    log.info(`permissions request ${String(req.id)} asks for neither filesystem nor network access: declined without a card`)
    return undefined
  }
  return {
    toolName: 'codex:permissions',
    input: grant.input,
    ...opt('danger', grant.danger),
    toolUseId: p.itemId,
    approval: { approvalKind: 'permissions', ...grant.facts, cwd: relativeCwd(p.cwd, ctx.cwd), ...opt('reason', p.reason) }
  }
}

function correlate(calls: McpCallRef[], turnId: string | null, args: unknown): McpCallRef | undefined {
  const inTurn = turnId === null ? calls : calls.filter((c) => c.turnId === turnId)
  const matches = inTurn.length > 1 && args !== undefined ? inTurn.filter((c) => isDeepStrictEqual(c.arguments, args)) : inTurn
  return matches.length === 1 ? matches[0] : undefined
}

export function toElicitation(req: ElicitationRequest): McpElicitationRequest | undefined {
  const p = req.params
  if (p.mode === 'form') return { server: p.serverName, message: p.message, mode: 'form', schema: p.requestedSchema }
  if (p.mode === 'url') return { server: p.serverName, message: p.message, mode: 'url', url: p.url }
  log.info(`elicitation ${String(req.id)} from ${p.serverName} is an openai-form elicitation: declined`)
  return undefined
}

function mcpFields(req: ElicitationRequest, ctx: MapCtx): Fields | undefined {
  const p = req.params
  if (!isRecord(p._meta) || !isMcpToolApproval(p)) return undefined
  const args: unknown = p._meta.tool_params
  const call = correlate(ctx.items.mcpCalls(p.threadId, p.serverName), p.turnId, args)
  const params = mcpParams(p._meta)
  return {
    toolName: 'codex:mcpTool',
    input: { server: p.serverName, ...(call ? { tool: call.tool } : {}), arguments: args ?? null },
    toolUseId: call?.itemId ?? `mcp:${String(req.id)}`,
    approval: {
      approvalKind: 'mcpTool',
      summary: clipLine(call ? `${p.serverName} · ${call.tool}` : p.serverName),
      detail: p.message,
      mcp: { server: p.serverName, ...(call ? { tool: call.tool } : {}), ...(params ? { params } : {}) },
      ...(call ? {} : { canTurn: false, canSession: false })
    }
  }
}
