// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { FileChange } from './changes'
import type { AgentEngine, BaseEvent } from './domain'
import type { PermissionMode } from './models'
import type { ComputerCardFacts } from './computer-use'

export interface PlanStep {
  id: string
  text: string
  status: 'pending' | 'in-progress' | 'done'
  session?: string | undefined
}

export type ApprovalKind =
  | 'command'
  | 'fileChange'
  | 'permissions'
  | 'network'
  | 'mcpTool'
  | 'browserSite'
  | 'browserScript'
  | 'browserUpload'
  | 'browserProfile'
  | 'terminal'
  | 'computerEnable'
  | 'computerApps'
  | 'computerAccess'
  | 'subAgent'
  | 'message'
  | 'mcpInput'
  | 'startSession'
  | 'schedule'

export type DangerKind =
  | 'egress'
  | 'reads-secrets'
  | 'overwrites-disk'
  | 'runs-downloaded-code'
  | 'deletes-files'
  | 'discards-work'
  | 'rewrites-history'
  | 'publishes-package'
  | 'changes-server-data'
  | 'stops-processes'
  | 'changes-permissions'
  | 'runs-as-root'
  | 'runs-as-admin'
  | 'runs-remote-trigger'
  | 'changes-design-project'
  | 'writes-outside-project'

export type NetworkProtocol = 'http' | 'https' | 'socks5Tcp' | 'socks5Udp'

export interface RequestedAccess {
  network?: boolean
  read?: string[]
  write?: string[]
  deny?: string[]
}

export interface McpCallFacts {
  server: string
  tool?: string
  params?: { name: string; value: string }[]
}

export type CommandShell = 'powershell' | 'windows'

export interface ApprovalFacts {
  shell?: CommandShell
  cwd?: string
  reason?: string
  stdin?: boolean
  outsideSandbox?: boolean
  files?: FileChange[]
  fileCount?: number
  grantRoot?: string
  canTurn?: boolean
  canSession?: boolean
  commandPrefix?: string
  network?: { host: string; protocol: NetworkProtocol }
  access?: RequestedAccess
  mcp?: McpCallFacts
  computer?: ComputerCardFacts
  browserProfile?: string
  subAgent?: { engine?: AgentEngine; worktree?: boolean }
  movesMoney?: true
}

export interface PermissionRequest extends ApprovalFacts {
  id: string
  toolName: string
  summary: string
  detail: string
  danger?: DangerKind
  kind?: 'plan' | 'permission'
  input: unknown
  agentId?: string
  escalationReason?: string
  escalationType?: string
  autoUnchecked?: true
  coversDeletes?: 'project' | 'worktree'
  switchesToAcceptEdits?: true
  coversEdits?: 'project' | 'worktree'
  approvalKind?: ApprovalKind
  toolUseId?: string
}

export const permissionRowId = (request: Pick<PermissionRequest, 'id' | 'toolUseId'>): string =>
  request.toolUseId ? request.toolUseId + ':permission' : request.id

export type PermissionDecision = 'allow-once' | 'allow-turn' | 'allow-session' | 'allow-all-commands' | 'deny' | 'turn-off'

export const isDenyDecision = (d: PermissionDecision): boolean => d === 'deny' || d === 'turn-off'

export type GateCancelReason = 'turn-ended' | 'resolved' | 'expired' | 'replied' | 'set-aside'

export type PlanExitMode = 'acceptEdits' | 'default'

export type PlanDecision =
  | { kind: 'approve'; mode: PlanExitMode }
  | { kind: 'keep-planning' }

export interface PlanRecord {
  plan: string
  mode: PermissionMode
  resolution: 'auto' | 'approved'
  at: number
}

export interface PermissionAutoDenial {
  toolName: string
  toolUseId: string
  reasonType?: string
  reason?: string
  message: string
  agentId?: string
  unchecked?: true
  approvable?: true
}

export type GateAnswer =
  | { kind: 'permission'; decision: PermissionDecision }
  | { kind: 'plan'; decision: PlanDecision }
  | { kind: 'question'; answers: string[][] | null }

export type PermissionEvent =
  | (BaseEvent & { type: 'plan.updated'; steps: PlanStep[] })
  | (BaseEvent & { type: 'permission.request'; request: PermissionRequest })
  | (BaseEvent & { type: 'permission.autodenied'; denial: PermissionAutoDenial })
  | (BaseEvent & { type: 'plan.decided'; record: PlanRecord })
  | (BaseEvent & { type: 'gate.cancelled'; requestId: string; reason?: GateCancelReason })
  | (BaseEvent & { type: 'gate.answered'; requestId: string; answer: GateAnswer })
  | (BaseEvent & { type: 'gate.deadline'; requestId: string; at: number })
