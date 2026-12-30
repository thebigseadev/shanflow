// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MessageKey } from '@shared/i18n'
import { DANGER_TEXT } from '@shared/danger-text'
import { ENGINE_NAME } from '@shared/engines'
import { isShellTool } from '@shared/tool-kind'
import { getT } from '../../../i18n'
import { folderName } from '../../composer/folder-name'
import { ownKeyTip } from '../../lib/keyHint'
import { siteParts } from './site-copy'
import { appNames, computerNote, isComputerCard } from './computer-copy'
import type {
  AutoDenialApproval,
  ChangeType,
  DangerKind,
  GateCancelReason,
  PermissionDecision,
  PermissionRequest
} from '@shared/protocol'

export type ApprovalStatus = 'pending' | 'allowed' | 'denied' | 'cancelled'

export const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

export const APPROVAL_NOTE: Record<'sending' | AutoDenialApproval, MessageKey> = {
  sending: 'thread.approval.note.sending',
  recorded: 'thread.approval.note.recorded',
  unavailable: 'thread.approval.note.unavailable'
}

export const keyTip = (n: number, tip: string) => ({ 'data-tip': tip, ...ownKeyTip({ key: String(n) }) })

export const commandText = (detail: string): string => detail.replace(/^\$ /, '')

export const dangerToConfirm = (request: PermissionRequest): DangerKind | undefined =>
  request.danger === 'egress' ? undefined : request.danger

export const dangerText = (danger: DangerKind): string => getT()(DANGER_TEXT[danger])

export function grantsNetwork(request: PermissionRequest): boolean {
  const access = request.access ?? {}
  return access.network === true && !access.read?.length && !access.write?.length && !access.deny?.length
}

const READS: Partial<Record<string, { title: MessageKey; noun: MessageKey }>> = {
  Read: { title: 'thread.approval.title.readFile', noun: 'thread.allow.noun.readFile' },
  Search: { title: 'thread.approval.title.readFolder', noun: 'thread.allow.noun.readFolder' }
}

export const accessNoun = (request: PermissionRequest): MessageKey =>
  READS[request.toolName]?.noun ?? (grantsNetwork(request) ? 'thread.allow.noun.network' : 'thread.allow.noun.moreAccess')

const accessTitle = (request: PermissionRequest): MessageKey =>
  READS[request.toolName]?.title ?? (grantsNetwork(request) ? 'thread.approval.title.useNetwork' : 'thread.approval.title.accessFiles')

export const fileCount = (request: PermissionRequest): number => request.fileCount ?? request.files?.length ?? 0

export const deletedCount = (request: PermissionRequest): number => request.files?.filter((f) => f.changeType === 'D').length ?? 0

export const deletesOnlySome = (request: PermissionRequest): boolean =>
  deletedCount(request) > 0 && deletedCount(request) < fileCount(request)

type Action = { key: MessageKey; params?: Record<string, string | number> }

function filesTitle(request: PermissionRequest): MessageKey {
  if (deletesOnlySome(request)) return 'thread.approval.title.editOrDeleteFiles'
  return deletedCount(request) ? 'thread.approval.title.deleteFiles' : 'thread.approval.title.editFiles'
}

function fileAction(request: PermissionRequest): Action {
  const n = fileCount(request)
  const type = request.files?.[0]?.changeType
  if (n === 1 && type === 'D') return { key: 'thread.approval.title.deleteFile' }
  if (n === 1 && type === 'R') return { key: 'thread.approval.title.moveFile' }
  if (n === 1) return { key: 'thread.approval.title.editFile' }
  return n ? { key: filesTitle(request), params: { count: n } } : { key: 'thread.approval.title.editTheseFiles' }
}

export function approvalTitle(request: PermissionRequest, engine: string): string {
  const { key, params } = approvalAction(request)
  return getT()(key, { engine, ...params })
}

function approvalAction(request: PermissionRequest): Action {
  switch (request.approvalKind) {
    case 'network':
      return { key: 'thread.approval.title.reachHost' }
    case 'fileChange':
      return fileAction(request)
    case 'permissions':
      return { key: accessTitle(request) }
    case 'mcpTool':
      return mcpAction(request)
    case 'browserSite':
      return { key: 'thread.approval.title.useWebsite' }
    case 'browserScript':
      return { key: 'thread.approval.title.runScript' }
    case 'browserUpload':
      return { key: 'thread.approval.title.upload', params: { target: request.summary } }
    case 'browserProfile':
      return { key: 'thread.approval.title.useProfile', params: { name: request.summary } }
    case 'terminal':
      return terminalAction(request)
    case 'subAgent':
      return subAgentAction(request)
    case undefined:
      return claudeAction(request.toolName)
    default:
      return { key: request.stdin ? 'thread.approval.title.sendInput' : 'thread.approval.title.runCommand' }
  }
}

function mcpName(toolName: string): string | undefined {
  const m = /^mcp__(.+?)__(.+)$/.exec(toolName)
  return m ? `${m[1]} · ${m[2]}` : undefined
}

export const toolLabel = (toolName: string): string => mcpName(toolName) ?? toolName

function claudeAction(toolName: string): Action {
  if (isShellTool(toolName)) return { key: 'thread.approval.title.runCommand' }
  switch (toolName) {
    case 'Write':
      return { key: 'thread.approval.title.writeFile' }
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return { key: 'thread.approval.title.editFile' }
    case 'WebFetch':
      return { key: 'thread.approval.title.fetchPage' }
    case 'WebSearch':
      return { key: 'thread.approval.title.searchWeb' }
    case 'SandboxNetworkAccess':
      return { key: 'thread.approval.title.reachHost' }
    default:
      return { key: 'thread.approval.title.useTool', params: { tool: toolLabel(toolName) } }
  }
}

export const terminalTool = (request: PermissionRequest): string =>
  request.toolName.slice(request.toolName.lastIndexOf('__') + 2)

function terminalAction(request: PermissionRequest): Action {
  switch (terminalTool(request)) {
    case 'open_terminal':
      return { key: 'thread.approval.title.openTerminal' }
    case 'send_keys':
      return { key: 'thread.approval.title.sendKeys', params: { name: request.summary } }
    default:
      return { key: 'thread.approval.title.runIn', params: { name: request.summary } }
  }
}

function subAgentAction({ subAgent }: PermissionRequest): Action {
  const agent = subAgent?.engine
  return agent
    ? { key: 'thread.approval.title.startWriter', params: { agent: ENGINE_NAME[agent] } }
    : { key: 'thread.approval.title.startWriterWorkflow' }
}

export function writerNote({ subAgent, cwd = '' }: PermissionRequest): string {
  const t = getT()
  const folder = folderName(cwd)
  if (!subAgent?.engine) return t('thread.approval.writer.workflow', { folder })
  return subAgent.worktree ? t('thread.approval.writer.worktree') : t('thread.approval.writer.folder', { folder })
}

function mcpAction(request: PermissionRequest): Action {
  const server = request.mcp?.server ?? 'MCP'
  const tool = request.mcp?.tool
  return tool
    ? { key: 'thread.approval.title.useTool', params: { tool: `${server} · ${tool}` } }
    : { key: 'thread.approval.title.useServerTool', params: { server } }
}

export function cwdMeta(cwd: string): string {
  return cwd === '.' ? getT()('thread.approval.cwd.session') : getT()('thread.approval.cwd.in', { cwd })
}

export const isClaudeEdit = (request: PermissionRequest): boolean =>
  request.approvalKind === undefined && EDIT_TOOLS.has(request.toolName)

const ALLOWED: Record<Exclude<PermissionDecision, 'deny' | 'turn-off'>, MessageKey> = {
  'allow-once': 'thread.approval.allowed.once',
  'allow-turn': 'thread.approval.allowed.turn',
  'allow-session': 'thread.approval.allowed.session',
  'allow-all-commands': 'thread.approval.allowed.allCommands'
}

function allowedNote(request: PermissionRequest, decision: PermissionDecision | undefined): string {
  if (decision === 'allow-session' && (isClaudeEdit(request) || request.switchesToAcceptEdits)) return getT()('thread.approval.allowed.acceptEdits')
  return getT()(ALLOWED[decision === undefined || decision === 'deny' || decision === 'turn-off' ? 'allow-once' : decision])
}

const firstLine = (text: string): string => {
  const cut = text.trim().indexOf('\n')
  return cut < 0 ? text.trim() : `${text.trim().slice(0, cut).trimEnd()} …`
}

const SUMMED = new Set<PermissionRequest['approvalKind']>(['browserScript', 'browserUpload', 'browserProfile', 'subAgent'])

export function noteDetail(request: PermissionRequest): string {
  if (isComputerCard(request)) return request.approvalKind === 'computerApps' ? appNames(request) : ''
  if (request.approvalKind === 'browserSite') {
    const { site, page } = siteParts(request.detail)
    return site + page
  }
  if (SUMMED.has(request.approvalKind)) return request.summary
  return request.approvalKind === 'terminal' && terminalTool(request) === 'open_terminal'
    ? request.summary
    : firstLine(commandText(request.detail))
}

export function cancelledNote(reason: GateCancelReason | undefined): string {
  if (reason === 'set-aside') return getT()('thread.elicit.cancelled')
  return getT()(reason === 'resolved' ? 'thread.approval.closedByCodex' : 'thread.approval.cancelledTurnEnded')
}

export function noteFor(
  request: PermissionRequest,
  status: ApprovalStatus,
  decision: PermissionDecision | undefined,
  cancelReason: GateCancelReason | undefined
): string {
  if (status !== 'cancelled' && isComputerCard(request)) return computerNote(request, status, decision)
  if (status === 'allowed') return allowedNote(request, decision)
  if (status === 'denied') return getT()('thread.approval.denied')
  return cancelledNote(cancelReason)
}
