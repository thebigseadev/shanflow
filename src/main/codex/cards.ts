// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { toolSeat } from '@shared/tool-kind'
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path'
import type { ActionCard, ActionStatus, ChangeType, FileChange, SentMark } from '@shared/protocol'
import { lineDiff, type LineDiff } from '@shared/line-diff'
import { parseUnifiedDiff } from '../changes/diff-parse'
import { cardDetail, classify, label, resultLabel, summarize } from '../tool-format'
import { isShellEgress, needsConfirm, shellDanger } from '../tool-danger'
import { newest } from './command-output'
import { browserCard, isBrowserCall } from './mcp/browser-cards'
import { busCard, busCompletion, isBusSend, mcpToolName, ownCard } from './mcp/bus-cards'
import { imageGenCard, imageGenCompletion } from './image-gen-cards'
import { imageViewCard, imageViewCompletion } from './image-view-cards'
import { imageParts, textParts } from './mcp/mcp-content'
import { computerCard, isTerminalCall, terminalCard } from './mcp/terminal-cards'
import { persistedOutput } from './persisted-output'
import { actionsOf, shellNamed, unwrapShell } from './shell-wrap'
import { dropUnknown, isKnownItem } from './server/known-wire'
import type { CommandAction } from './server/protocol/v2/CommandAction'
import type { FileUpdateChange } from './server/protocol/v2/FileUpdateChange'
import type { PatchChangeKind } from './server/protocol/v2/PatchChangeKind'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'
export type CommandItem = Extract<ThreadItem, { type: 'commandExecution' }>
export type FileChangeItem = Extract<ThreadItem, { type: 'fileChange' }>
type McpItem = Extract<ThreadItem, { type: 'mcpToolCall' }>
type WebSearchItem = Extract<ThreadItem, { type: 'webSearch' }>
type CommandTool = 'Read' | 'Grep' | 'Bash'

export const CODEX_MAX_OUTPUT = 512_000

export interface ItemCompletion {
  actionId: string
  status: ActionStatus
  resultLabel?: string | undefined
  output: string
  replace?: true | undefined
  diff?: FileChange | undefined
  sent?: SentMark | undefined
  images?: string[] | undefined
}

export function cardsFor(item: ThreadItem, cwd: string): ActionCard[] {
  switch (item.type) {
    case 'commandExecution':
      return item.source === 'userShell' ? [] : [commandCard(item, cwd)]
    case 'fileChange':
      return item.changes.map((change, i) => patchCard(patchCardId(item.id, i), change, cwd))
    case 'mcpToolCall':
      return [mcpItemCard(item)]
    case 'webSearch':
      return [webSearchCard(item)]
    case 'imageGeneration':
      return [imageGenCard(item)]
    case 'imageView':
      return [imageViewCard(item, cwd)]
    default:
      return noCards(item)
  }
}

export function completionsFor(item: ThreadItem, cwd: string): ItemCompletion[] {
  switch (item.type) {
    case 'commandExecution':
      return item.source === 'userShell' ? [] : [commandCompletion(item)]
    case 'fileChange':
      return item.changes.map((change, i) => patchCompletion(item, change, i, cwd))
    case 'mcpToolCall':
      return [isBusSend(item) ? busCompletion(item, textParts(item.result?.content ?? [])) : mcpCompletion(item)]
    case 'webSearch':
      return [{ actionId: item.id, status: 'done', output: '' }]
    case 'imageGeneration':
      return [imageGenCompletion(item)]
    case 'imageView':
      return [imageViewCompletion(item, cwd)]
    default:
      return noCards(item)
  }
}

function noCards(item: ThreadItem): [] {
  if (!isKnownItem(item)) dropUnknown('ThreadItem type', item.type)
  return []
}

function unknownStatus(kind: string, status: unknown): ActionStatus {
  dropUnknown(kind, status)
  return 'running'
}

const patchCardId = (itemId: string, index: number): string => `${itemId}#${index}`

function commandTool(actions: CommandAction[]): CommandTool {
  if (!actions.length) return 'Bash'
  if (actions.every((a) => a.type === 'read')) return 'Read'
  if (actions.every((a) => a.type === 'listFiles' || a.type === 'search')) return 'Grep'
  return 'Bash'
}

function innerCommand(item: CommandItem): string {
  const actions = actionsOf(item)
  const only = actions.length === 1 ? actions[0] : undefined
  return only?.command ?? unwrapShell(item.command)
}

function commandCard(item: CommandItem, cwd: string): ActionCard {
  const actions = actionsOf(item)
  const tool = commandTool(actions)
  const command = innerCommand(item)
  const shell = shellNamed(item.command)
  return {
    id: item.id,
    kind: classify(tool),
    name: label(tool),
    tool,
    subtitle: commandSubtitle(tool, actions, command, cwd),
    ...cardDetail('Bash', { command }),
    destructive: needsConfirm(shellDanger(command, shell)),
    status: 'running',
    ...(isShellEgress(command, shell) ? { egress: true } : {})
  }
}

function commandSubtitle(tool: CommandTool, actions: CommandAction[], inner: string, cwd: string): string {
  const first = actions[0]
  if (tool === 'Read' && first?.type === 'read') return summarize('Read', { file_path: resolve(cwd, first.path) })
  if (tool === 'Grep') return searchSubtitle(actions) ?? inner
  return summarize('Bash', { command: inner })
}

function searchSubtitle(actions: CommandAction[]): string | undefined {
  for (const a of actions) {
    if (a.type === 'search' && a.query) return summarize('Grep', { pattern: a.query, ...(a.path ? { path: a.path } : {}) })
  }
  for (const a of actions) if (a.type === 'listFiles' && a.path) return a.path
  return undefined
}

const targetPath = (change: FileUpdateChange): string =>
  (change.kind.type === 'update' && change.kind.move_path) || change.path

function patchCard(id: string, change: FileUpdateChange, cwd: string): ActionCard {
  const tool = change.kind.type === 'add' ? 'Write' : 'Edit'
  return {
    id,
    kind: classify(tool),
    name: label(tool),
    tool,
    subtitle: summarize(tool, { file_path: resolve(cwd, targetPath(change)) }),
    destructive: change.kind.type === 'delete',
    status: 'running'
  }
}

function mcpItemCard(item: McpItem): ActionCard {
  if (isBusSend(item)) return busCard(item)
  const own = ownCard(item)
  if (own) return own
  if (isBrowserCall(item)) return browserCard(item)
  return isTerminalCall(item) ? terminalCard(item) : (computerCard(item) ?? mcpCard(item))
}

function mcpCard(item: McpItem): ActionCard {
  return {
    id: item.id,
    kind: 'other',
    name: item.tool,
    tool: mcpToolName(item), ...toolSeat(mcpToolName(item)),
    subtitle: `${item.server} · ${item.tool}`,
    destructive: false,
    status: 'running'
  }
}

function webSearchCard(item: WebSearchItem): ActionCard {
  return {
    id: item.id,
    kind: 'web',
    name: label('WebSearch'),
    tool: 'WebSearch',
    subtitle: item.query,
    destructive: false,
    egress: true,
    status: 'running'
  }
}

function capOutput(text: string): string {
  if (text.length <= CODEX_MAX_OUTPUT) return text
  const half = CODEX_MAX_OUTPUT / 2
  const headEnd = isHighSurrogate(text.charCodeAt(half - 1)) ? half - 1 : half
  return `${text.slice(0, headEnd)}\n… [output truncated] …\n${newest(text, half)}`
}

const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff

function commandCompletion(item: CommandItem): ItemCompletion {
  const output = persistedOutput(item.aggregatedOutput ?? '')
  const base = { actionId: item.id, output, ...(item.aggregatedOutput !== null ? { replace: true as const } : {}) }
  switch (item.status) {
    case 'inProgress':
      return { ...base, status: 'running' }
    case 'declined':
      return { ...base, status: 'error', resultLabel: 'declined' }
    case 'failed':
      return { ...base, status: 'error', resultLabel: item.exitCode === null ? 'failed' : `exit ${item.exitCode}` }
    case 'completed':
      if (item.exitCode !== null && item.exitCode !== 0) return { ...base, status: 'error', resultLabel: `exit ${item.exitCode}` }
      return { ...base, status: 'done', resultLabel: resultLabel(classify(commandTool(actionsOf(item))), output) }
    default:
      return { ...base, status: unknownStatus('CommandExecutionStatus', item.status) }
  }
}

function patchCompletion(item: FileChangeItem, change: FileUpdateChange, index: number, cwd: string): ItemCompletion {
  const actionId = patchCardId(item.id, index)
  switch (item.status) {
    case 'completed':
      return { actionId, status: 'done', output: '', diff: fileDiff(change, cwd) }
    case 'inProgress':
      return { actionId, status: 'running', output: '' }
    case 'declined':
    case 'failed':
      return { actionId, status: 'error', resultLabel: item.status, output: '' }
    default:
      return { actionId, status: unknownStatus('PatchApplyStatus', item.status), output: '' }
  }
}

function mcpCompletion(item: McpItem): ItemCompletion {
  const content = item.result?.content ?? []
  const output = capOutput(textParts(content))
  switch (item.status) {
    case 'inProgress':
      return { actionId: item.id, status: 'running', output }
    case 'failed':
      return { actionId: item.id, status: 'error', resultLabel: item.error?.message ?? 'failed', output }
    case 'completed': {
      const images = imageParts(content)
      return { actionId: item.id, status: 'done', output, ...(images.length ? { images } : {}) }
    }
    default:
      return { actionId: item.id, status: unknownStatus('McpToolCallStatus', item.status), output }
  }
}

const relativeTo = (cwd: string, path: string): string => (isAbsolute(path) && cwd ? relative(cwd, path) : path)

export const changedPaths = (change: FileUpdateChange, cwd: string): string[] =>
  [...new Set([change.path, targetPath(change)])].map((path) => relativeTo(cwd, path))

export function fileDiff(change: FileUpdateChange, cwd: string): FileChange {
  const path = relativeTo(cwd, targetPath(change))
  const dir = dirname(path)
  const { hunks, additions, deletions, truncated } = diffBody(change.kind, withoutMoveTrailer(change).replace(/\n$/, ''))
  return {
    path,
    fileName: basename(path),
    dir: dir === '.' ? '' : `${dir}/`,
    changeType: changeTypeOf(change.kind),
    ...(change.kind.type === 'update' && change.kind.move_path ? { oldPath: relativeTo(cwd, change.path) } : {}),
    additions,
    deletions,
    ...(truncated ? { truncated } : {}),
    hunks
  }
}

function withoutMoveTrailer({ kind, diff }: FileUpdateChange): string {
  if (kind.type !== 'update' || !kind.move_path) return diff
  const trailer = `\n\nMoved to: ${kind.move_path}`
  return diff.endsWith(trailer) ? diff.slice(0, -trailer.length) : diff
}

function diffBody(kind: PatchChangeKind, body: string): LineDiff {
  if (kind.type === 'add') return lineDiff('', body)
  if (kind.type === 'delete') return lineDiff(body, '')
  return parseUnifiedDiff(body)
}

function changeTypeOf(kind: PatchChangeKind): ChangeType {
  if (kind.type === 'add') return 'A'
  if (kind.type === 'delete') return 'D'
  return kind.move_path ? 'R' : 'M'
}
