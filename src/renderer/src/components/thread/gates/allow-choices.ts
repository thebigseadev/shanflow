// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionDecision, PermissionRequest } from '@shared/protocol'
import type { MessageKey } from '@shared/i18n'
import { isShellTool } from '@shared/tool-kind'
import { getT } from '../../../i18n'
import { accessNoun, dangerToConfirm, deletedCount, deletesOnlySome, fileCount, isClaudeEdit, toolLabel } from './approval-copy'

export interface ScopeLine {
  lead: string
  code?: string
  tail: string
}

export interface ScopeItem {
  decision: PermissionDecision
  label: string
  line: ScopeLine
  apart?: true
}

const CODE = '\u2063'

export const isCommand = (request: PermissionRequest): boolean =>
  !request.stdin &&
  (request.approvalKind === 'command' || (request.approvalKind === undefined && isShellTool(request.toolName)))

type Noun = { key: MessageKey; code?: string }

function grantNoun(request: PermissionRequest): Noun {
  if (isCommand(request) || request.approvalKind === 'terminal')
    return request.commandPrefix ? { key: 'thread.allow.noun.code', code: request.commandPrefix } : { key: 'thread.allow.noun.command' }
  switch (request.approvalKind) {
    case 'command':
      return { key: 'thread.allow.noun.input' }
    case 'fileChange':
      return { key: fileCount(request) === 1 ? 'thread.allow.noun.editFile' : 'thread.allow.noun.editFiles' }
    case 'network':
      return { key: 'thread.allow.noun.host' }
    case 'permissions':
      return { key: accessNoun(request) }
    case 'mcpTool':
      return { key: 'thread.allow.noun.tool' }
    case 'browserSite':
      return { key: 'thread.allow.noun.site' }
    case 'browserScript':
      return { key: 'thread.allow.noun.scripts' }
    case 'browserUpload':
      return { key: 'thread.allow.noun.uploads' }
    default:
      return toolNoun(request)
  }
}

function toolNoun({ toolName, input }: PermissionRequest): Noun {
  const { command, skill, name } = (input ?? {}) as { command?: string; skill?: string; name?: string }
  switch (toolName) {
    case 'Read':
      return { key: 'thread.allow.noun.readFile' }
    case 'Glob':
    case 'Grep':
      return { key: 'thread.allow.noun.readFolder' }
    case 'SandboxNetworkAccess':
      return { key: 'thread.allow.noun.host' }
    case 'Monitor':
      return { key: command ? 'thread.allow.noun.command' : 'thread.allow.noun.host' }
    case 'Skill':
      return { key: 'thread.allow.noun.code', code: skill ?? toolName }
    case 'Workflow':
      return { key: 'thread.allow.noun.code', code: name ?? toolName }
    default:
      return { key: 'thread.allow.noun.code', code: toolLabel(toolName) }
  }
}

function onceFilesKey(request: PermissionRequest): MessageKey {
  const one = fileCount(request) === 1
  if (deletesOnlySome(request)) return 'thread.allow.once.editOrDeleteFiles'
  if (deletedCount(request)) return one ? 'thread.allow.once.deleteFile' : 'thread.allow.once.deleteFiles'
  return one ? 'thread.allow.once.edit' : 'thread.allow.once.edits'
}

function onceKey(request: PermissionRequest): MessageKey {
  if (isCommand(request)) return 'thread.allow.once.command'
  if (isClaudeEdit(request)) return 'thread.allow.once.edit'
  switch (request.approvalKind) {
    case 'command':
      return 'thread.allow.once.input'
    case 'fileChange':
      return onceFilesKey(request)
    case 'browserSite':
      return 'thread.allow.once.page'
    case 'browserScript':
      return 'thread.allow.once.script'
    case 'browserUpload':
      return 'thread.allow.once.upload'
    case 'subAgent':
      return request.subAgent?.engine ? 'thread.allow.once.subAgent' : 'thread.allow.once.workflow'
    default:
      return 'thread.allow.once.request'
  }
}

function scopeLine(text: string, code?: string): ScopeLine {
  const at = text.indexOf(CODE)
  return at < 0 || code === undefined ? { lead: text, tail: '' } : { lead: text.slice(0, at), code, tail: text.slice(at + 1) }
}

function nounLine(key: MessageKey, noun: Noun, params: Record<string, string> = {}): ScopeLine {
  const t = getT()
  return scopeLine(t(key, { ...params, noun: t(noun.key, { code: CODE }) }), noun.code)
}

const DELETES_LINE = {
  project: 'thread.allow.line.deletesInProject',
  worktree: 'thread.allow.line.deletesInWorktree'
} as const

const EDITS_LINE = {
  project: 'thread.allow.line.editsInProject',
  worktree: 'thread.allow.line.editsInWorktree'
} as const

const SWITCH_LINE = {
  project: 'thread.allow.line.acceptEditsInProject',
  worktree: 'thread.allow.line.acceptEditsInWorktree'
} as const

export const lineText = (line: ScopeLine): string => `${line.lead}${line.code ?? ''}${line.tail}`

export function allowChoices(
  request: PermissionRequest,
  span = getT()('thread.allow.thisSession')
): { primary: ScopeItem; items: ScopeItem[] } {
  const t = getT()
  if (request.approvalKind === 'browserProfile')
    return { primary: { decision: 'allow-session', label: t('common.allow'), line: scopeLine(t('thread.extAsk.use', { name: request.summary })) }, items: [] }
  const once: ScopeItem = {
    decision: 'allow-once',
    label: t('thread.approval.allowOnce'),
    line: scopeLine(t(onceKey(request)))
  }
  const session = (): ScopeItem => ({
    decision: 'allow-session',
    label: t('thread.allow.label.session'),
    line: request.coversDeletes
      ? scopeLine(t((request.switchesToAcceptEdits ? SWITCH_LINE : DELETES_LINE)[request.coversDeletes]))
      : nounLine('thread.allow.line.session', grantNoun(request), { span })
  })
  if (dangerToConfirm(request)) return { primary: once, items: request.canSession ? [session()] : [] }
  if (isClaudeEdit(request) && request.canSession !== false) {
    const edits = request.coversEdits ? scopeLine(t(EDITS_LINE[request.coversEdits])) : nounLine('thread.allow.line.turn', { key: 'thread.allow.noun.editFile' })
    return {
      primary: {
        decision: 'allow-session',
        label: t('thread.allow.label.session'),
        line: scopeLine(t('thread.allow.line.acceptEdits'))
      },
      items: [
        once,
        { decision: 'allow-turn', label: t('thread.allow.label.turn'), line: edits }
      ]
    }
  }
  const noun = grantNoun(request)
  const turn: ScopeItem[] =
    request.canTurn === false
      ? []
      : [{ decision: 'allow-turn', label: t('thread.allow.label.turn'), line: nounLine('thread.allow.line.turn', noun) }]
  if (request.canSession === false) return { primary: once, items: turn }
  const all: ScopeItem[] = isCommand(request)
    ? [
        {
          decision: 'allow-all-commands',
          label: t('thread.allow.label.allCommands'),
          line: scopeLine(t('thread.allow.line.everyCommand')),
          apart: true
        }
      ]
    : []
  return { primary: session(), items: [once, ...turn, ...all] }
}
