// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionRoot, type ApprovalFacts, type ApprovalKind, type PermissionDecision, type PermissionRequest } from '@shared/protocol'
import type { PermissionOutcome, PermissionScope, ToolPermissionRequest } from '../../ports'
import { needsConfirm } from '../../tool-danger'
import { commandPrefix } from '../../command-prefix'
import { shellOf } from '../../command-shell'
import { isEditInside } from '../../edit-scope'
import { EDIT_TOOLS, editedPath, isCommandTool, isOnceOnly } from './card-grants'
import { claudeCard } from './claude-card'
import { folderNoun, type Place } from './red-card'

export interface PermissionRequestArgs extends ToolPermissionRequest {
  sessionId: string
  projectPath: string
  summary: string
  detail: string
  kind?: 'plan' | 'permission' | undefined
}

export const DISMISSED: PermissionOutcome = { decision: 'deny', classification: 'user_reject', cancelled: true }
export const TIMED_OUT: PermissionOutcome = { decision: 'deny', classification: 'user_reject', timedOut: true }
export const HELD: PermissionOutcome = { decision: 'deny', classification: 'user_reject', held: true }

const SITE_SCOPES: Partial<Record<PermissionDecision, PermissionScope>> = {
  'allow-turn': 'turn',
  'allow-session': 'session'
}

export function outcomeFor(decision: PermissionDecision, engine: boolean, site = false): PermissionOutcome {
  if (decision === 'deny') return { decision: 'deny', classification: 'user_reject' }
  if (decision === 'turn-off') return { decision: 'deny', classification: 'user_reject', turnedOff: true }
  if (!engine) return { decision: 'allow', classification: 'user_temporary' }
  return { decision: 'allow', classification: 'user_temporary', scope: (site && SITE_SCOPES[decision]) || 'once' }
}

const DECISIONS = new Set<PermissionDecision>([
  'allow-once',
  'allow-turn',
  'allow-session',
  'allow-all-commands',
  'deny',
  'turn-off'
])

export function validated(decision: PermissionDecision, request: PermissionRequest): PermissionDecision {
  if (!DECISIONS.has(decision)) return 'deny'
  if (decision === 'turn-off') return request.approvalKind === 'computerEnable' ? 'turn-off' : 'deny'
  if (decision === 'deny') return 'deny'
  if (needsConfirm(request.danger)) return decision === 'allow-session' && request.canSession ? decision : 'allow-once'
  let d = decision
  if (d === 'allow-all-commands' && !isCommandTool(request.toolName, request.approvalKind)) d = 'allow-session'
  if ((d === 'allow-session' || d === 'allow-all-commands') && request.canSession === false) d = 'allow-once'
  if (d === 'allow-turn' && request.canTurn === false) d = 'allow-once'
  return d
}

export function permissionArgs(
  sessionId: string,
  projectPath: string,
  req: ToolPermissionRequest
): PermissionRequestArgs {
  const { approval } = req
  const card = approval ? { summary: approval.summary, detail: approval.detail } : claudeCard(req.toolName, req.input)
  return { ...req, ...card, sessionId, projectPath }
}

function approvalFacts({ approval, toolName, input, danger, outsideSandbox }: PermissionRequestArgs): ApprovalFacts & { approvalKind?: ApprovalKind } {
  const { summary: _summary, detail: _detail, ...facts } = approval ?? { summary: '', detail: '' }
  const command =
    isCommandTool(toolName, approval?.approvalKind) && !approval?.stdin && !needsConfirm(danger) && typeof input.command === 'string'
      ? commandPrefix(input.command, shellOf(toolName, approval?.shell))
      : undefined
  const lasts = approval !== undefined || !isOnceOnly(toolName, input)
  return { canTurn: lasts, canSession: lasts, ...(outsideSandbox ? { outsideSandbox } : {}), ...facts, ...(command ? { commandPrefix: command } : {}) }
}

export function editFacts({ toolName, approval, input }: PermissionRequestArgs, place: Place): Pick<PermissionRequest, 'coversEdits'> {
  const isEdit = approval === undefined && EDIT_TOOLS.has(toolName)
  return isEdit && isEditInside(editedPath(input), sessionRoot(place)) ? { coversEdits: folderNoun(place) } : {}
}

export function requestOf(id: string, args: PermissionRequestArgs, card?: { facts: Partial<PermissionRequest> }): PermissionRequest {
  return {
    id,
    toolName: args.toolName,
    summary: args.summary,
    detail: args.detail,
    ...(args.danger !== undefined ? { danger: args.danger } : {}),
    ...(args.kind !== undefined ? { kind: args.kind } : {}),
    input: args.input,
    ...(args.agentId !== undefined ? { agentId: args.agentId } : {}),
    ...(args.escalationReason !== undefined ? { escalationReason: args.escalationReason } : {}),
    ...(args.toolUseId !== undefined ? { toolUseId: args.toolUseId } : {}),
    ...approvalFacts(args),
    ...card?.facts,
    ...(args.autoUnchecked ? { autoUnchecked: true, canTurn: false, canSession: false } : {})
  }
}

export function expiredLabel(request: PermissionRequest): string {
  const input = request.input as { command?: unknown } | null
  return typeof input?.command === 'string' ? input.command : request.summary
}

export const isAutoAllowable = (args: PermissionRequestArgs): boolean =>
  args.kind !== 'plan' && args.approval === undefined && !needsConfirm(args.danger)
