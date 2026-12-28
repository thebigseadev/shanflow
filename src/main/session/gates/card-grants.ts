// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isComputerApproval, type ApprovalKind, type PermissionRequest } from '@shared/protocol'
import { isShellTool } from '@shared/tool-kind'
import { commandKey } from '../../command-prefix'
import { shellOf } from '../../command-shell'
import { placeOf, sameFile } from '../../edit-scope'
import { holds } from '../../red-scope'
import { SANDBOX_NETWORK } from './claude-card'

export type GrantScope = 'turn' | 'session'

export const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

const record = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : {}
const text = (v: unknown): string => (typeof v === 'string' ? v : '')

export const editedPath = (input: unknown): string => text(record(input).file_path) || text(record(input).notebook_path)

function fileKeys(kind: 'edit' | 'read', path: string): string[] {
  const file = sameFile(path)
  return file ? [`${kind}\n${file}`] : []
}

export const isCommandTool = (toolName: string, kind: ApprovalKind | undefined): boolean =>
  kind === 'command' || (kind === undefined && isShellTool(toolName))

const commandScope = ({ toolName, outsideSandbox }: PermissionRequest): string => (outsideSandbox ? `${toolName}:outside` : toolName)

const editKeys = ({ coversEdits, input }: PermissionRequest): string[] =>
  coversEdits ? [`edits\n${coversEdits}`] : fileKeys('edit', editedPath(input))

const named = (kind: string, name: string | undefined): string[] => (name ? [`${kind}\n${name}`] : [])

function monitorKeys(input: Record<string, unknown>): string[] {
  const [command, url] = [text(input.command), text(record(input.ws).url)]
  if (command) return url ? [] : named('monitor', command)
  return named('socket', URL.canParse(url) ? new URL(url).host : undefined)
}

const LEAVES_FOLDER = /\.\.|(?:^|[{,(|])\s*(?:[\\/~]|[A-Za-z]:)/

function searchKeys(tool: string, input: Record<string, unknown>): string[] {
  const leaves = tool === 'Glob' && LEAVES_FOLDER.test(text(input.pattern))
  return leaves ? [] : named('search', placeOf(text(input.path)))
}

const isNamedOnCard = (tool: string): boolean => tool === 'WebFetch' || tool === 'WebSearch' || tool.startsWith('mcp__')

function toolKeys(tool: string, input: Record<string, unknown>): string[] {
  switch (tool) {
    case 'Read':
      return fileKeys('read', text(input.file_path))
    case 'Skill':
      return named('skill', text(input.skill))
    case 'Monitor':
      return monitorKeys(input)
    case 'Workflow':
      return input.script || input.scriptPath ? [] : named('workflow', text(input.name))
    case 'Glob':
    case 'Grep':
      return searchKeys(tool, input)
    case SANDBOX_NETWORK:
      return named('host', text(input.host))
    default:
      return isNamedOnCard(tool) ? named('tool', tool) : []
  }
}

export const isOnceOnly = (tool: string, input: Record<string, unknown>): boolean =>
  !EDIT_TOOLS.has(tool) && !isShellTool(tool) && toolKeys(tool, input).length === 0

export const isNameEnough = (tool: string): boolean => isShellTool(tool) || EDIT_TOOLS.has(tool) || isNamedOnCard(tool)

function grantKeys(request: PermissionRequest): string[] {
  const input = record(request.input)
  const tool = request.toolName
  if (request.stdin) return [`stdin\n${text(input.command)}`]
  if (isCommandTool(tool, request.approvalKind)) return [`${commandScope(request)}\n${commandKey(text(input.command), shellOf(tool, request.shell))}`]
  if (EDIT_TOOLS.has(tool)) return editKeys(request)
  switch (request.approvalKind) {
    case 'fileChange':
      return (Array.isArray(input.paths) ? input.paths : []).map((p) => `file\n${text(p)}`)
    case 'network':
      return [`host\n${text(input.host)}`]
    case 'permissions':
      return [`access\n${request.detail}`]
    case 'mcpTool':
      return [`mcp\n${text(input.server)}\n${text(input.tool)}`]
    case 'browserScript':
    case 'browserUpload':
      return [`${request.approvalKind}\n${tool}`]
    case 'terminal':
      return typeof input.command === 'string' ? [`terminal\n${commandKey(input.command, request.shell)}`] : []
    case 'browserProfile':
      return []
    default:
      return toolKeys(tool, input)
  }
}

const isInsideSearched = (key: string, held: Set<string>): boolean =>
  key.startsWith('search\n') && [...held].some((h) => h.startsWith('search\n') && holds(h, key))

function covered(request: PermissionRequest, held: Set<string>): boolean {
  if (!request.stdin && isCommandTool(request.toolName, request.approvalKind) && held.has(`${commandScope(request)}\nall`)) return true
  const keys = grantKeys(request)
  return keys.length > 0 && keys.every((k) => held.has(k) || isInsideSearched(k, held))
}

export class CardGrants {
  private readonly turn = new Map<string, Set<string>>()
  private readonly session = new Map<string, Set<string>>()
  private readonly red = new Map<string, Set<string>>()

  public grant(sessionId: string, scope: GrantScope, request: PermissionRequest): void {
    if (isComputerApproval(request.approvalKind)) return
    this.add(scope, sessionId, grantKeys(request))
  }

  public grantAllCommands(sessionId: string, request: PermissionRequest): void {
    this.add('session', sessionId, [`${request.toolName}\nall`, `${commandScope(request)}\nall`])
  }

  public allows(sessionId: string, request: PermissionRequest): boolean {
    if (isComputerApproval(request.approvalKind)) return false
    const held = new Set([...(this.turn.get(sessionId) ?? []), ...(this.session.get(sessionId) ?? [])])
    return held.size > 0 && covered(request, held)
  }

  public grantRed(sessionId: string, key: string): void {
    this.red.set(sessionId, (this.red.get(sessionId) ?? new Set<string>()).add(key))
  }

  public allowsRed(sessionId: string, key: string): boolean {
    return this.red.get(sessionId)?.has(key) ?? false
  }

  public endTurn(sessionId: string): void {
    this.turn.delete(sessionId)
  }

  public revoke(sessionId: string): void {
    this.turn.delete(sessionId)
    this.session.delete(sessionId)
    this.red.delete(sessionId)
  }

  public revokeServer(sessionId: string, server: string): void {
    for (const held of [this.turn.get(sessionId), this.session.get(sessionId)])
      for (const key of held ?? []) if (key.includes(`\nmcp__${server}__`)) held!.delete(key)
  }

  private add(scope: GrantScope, sessionId: string, keys: string[]): void {
    const sets = scope === 'turn' ? this.turn : this.session
    const set = sets.get(sessionId) ?? new Set<string>()
    for (const key of keys) set.add(key)
    sets.set(sessionId, set)
  }
}
