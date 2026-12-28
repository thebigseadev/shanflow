// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionKind, CodeReviewCall, NextStep } from '@shared/protocol'
import { CROSS_AGENT_TOOL, START_WORKFLOW_TOOL, classify, engineAgentType, isShellTool } from '@shared/tool-kind'
import { bashTitle } from './bash-title'
import { messageParts, sendOutcome } from './message-card'
import { browserSubtitle } from './browser/tool-rows'
import { terminalDetail, terminalSubtitle } from './terminal/tool-rows'
import { computerSubtitle } from './computer/tool-rows'
import { boardSubtitle } from './session/board/board-tool-rows'
import { sessionMapSubtitle } from './session/session-map/map-tool-rows'
import { parseWorkflowMeta } from './transcript/workflow-meta'
import { cardForm } from './card-form'

export { classify }

export { label } from './tool-label'

export function pickPath(input: Record<string, unknown> | undefined): string | undefined {
  const p = input?.file_path ?? input?.path ?? input?.notebook_path
  return typeof p === 'string' ? p : undefined
}

export type AgentResolver = (id: string) => string

const passThrough: AgentResolver = (id) => id

const nonBlank = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined)

function questionTitle(i: Record<string, unknown>): string {
  const qs = Array.isArray(i.questions) ? i.questions : []
  const first = qs[0] as Record<string, unknown> | undefined
  const text = nonBlank(first?.question) ?? 'a question'
  return qs.length > 1 ? `${text} (+${qs.length - 1} more)` : text
}

function unknownToolTitle(toolName: string): string {
  const mcp = /^mcp__(.+?)__(.+)$/.exec(toolName)
  return mcp ? `${mcp[1]} · ${mcp[2]}` : toolName
}

function runCommandTitle(toolName: string, i: Record<string, unknown>): string {
  if (toolName === 'REPL') return nonBlank(i.code)?.split('\n', 1)[0] ?? 'Run command'
  return nonBlank(i.description) ?? bashTitle(i.command) ?? 'Run command'
}

const CLAUDE_SHAPE: Record<string, string> = { [CROSS_AGENT_TOOL]: 'Agent', [START_WORKFLOW_TOOL]: 'Workflow' }

export function summarize(
  toolName: string,
  input: Record<string, unknown> | undefined,
  resolveAgent: AgentResolver = passThrough
): string {
  const i = input ?? {}
  if (toolName.includes('send_message_to_session')) return nonBlank(i.title) ?? `→ ${i.target ?? ''}`
  if (isShellTool(toolName)) return runCommandTitle(toolName, i)
  switch (CLAUDE_SHAPE[toolName] ?? toolName) {
    case 'SendMessage':
      return nonBlank(i.summary) ?? `→ ${resolveAgent(String(i.to ?? ''))}`
    case 'Monitor':
      return nonBlank(i.description) ?? 'watch for events'
    case 'Workflow':
      return nonBlank(i.name) ?? nonBlank(parseWorkflowMeta(String(i.script ?? '')).name) ?? 'run a workflow'
    case 'TaskStop':
      return `stop ${resolveAgent(String(i.task_id ?? i.shell_id ?? 'task'))}`
    case 'KillBash':
    case 'KillShell':
      return `stop ${resolveAgent(String(i.shell_id ?? i.task_id ?? 'shell'))}`
    case 'RefreshMcpTools':
      return 'Refreshed MCP tools'
    case 'ListMcpResourcesTool':
      return nonBlank(i.server) ? `${i.server} resources` : 'MCP resources'
    case 'ReadMcpResourceTool': {
      const server = nonBlank(i.server) ?? 'server'
      return nonBlank(i.uri) ? `${server} · ${i.uri}` : server
    }
    case 'CronCreate':
      return nonBlank(i.cron) ? `schedule (${i.cron})` : 'schedule a task'
    case 'CronDelete':
      return `cancel job ${i.id ?? ''}`.trimEnd()
    case 'CronList':
      return 'list scheduled jobs'
    case 'ScheduleWakeup':
      return i.stop ? 'end the loop' : nonBlank(i.reason) ?? 'schedule a wake-up'
    case 'PushNotification':
      return nonBlank(i.message) ?? 'send a notification'
    case 'RemoteTrigger':
      return `${i.action ?? 'call'}${i.trigger_id ? ` ${i.trigger_id}` : ''}`
    case 'DesignSync':
      return nonBlank(i.method) ?? 'sync design'
    case 'EnterWorktree':
      return nonBlank(i.name) ?? nonBlank(i.path) ?? 'a worktree'
    case 'ExitWorktree':
      return `${i.action ?? 'exit'} worktree`
    case 'ReportFindings': {
      const n = Array.isArray(i.findings) ? i.findings.length : 0
      return n === 1 ? '1 finding' : `${n} findings`
    }
    case 'Read':
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'NotebookEdit':
      return String(i.file_path ?? i.path ?? '')
    case 'REPL':
      return runCommandTitle(toolName, i)
    case 'BashOutput':
    case 'TaskOutput': {
      const t = nonBlank(i.task_id)
      const id = nonBlank(i.bash_id) ?? (t && resolveAgent(t))
      return id ? `${id} — output` : 'background task output'
    }
    case 'EnterPlanMode':
      return 'plan mode'
    case 'ExitPlanMode':
      return 'a plan'
    case 'AskUserQuestion':
      return questionTitle(i)
    case 'Grep':
      return `"${i.pattern ?? ''}"${i.path ? ` in ${i.path}` : ''}`
    case 'Glob':
      return String(i.pattern ?? '')
    case 'WebFetch':
      return String(i.url ?? '')
    case 'WebSearch':
      return `"${i.query ?? ''}"`
    case 'Task':
    case 'Agent':
      return typeof i.description === 'string' ? i.description : 'Sub-task'
    case 'ToolSearch': {
      const q = nonBlank(i.query)?.trim()
      if (q?.startsWith('select:'))
        return q
          .slice('select:'.length)
          .split(',')
          .map((n) => unknownToolTitle(n.trim()))
          .join(', ')
      return q ? `"${q}"` : 'load tool schemas'
    }
    case 'Artifact':
      if (i.action === 'list') return 'list artifacts'
      return nonBlank(i.title) ?? nonBlank(i.description) ?? nonBlank(i.file_path)?.split('/').pop() ?? 'publish a page'
    case 'Skill':
      return typeof i.skill === 'string' ? i.skill : 'skill'
    default:
      return browserSubtitle(toolName, i) ?? terminalSubtitle(toolName, i) ?? computerSubtitle(toolName, i) ?? boardSubtitle(toolName, i) ?? sessionMapSubtitle(toolName) ?? unknownToolTitle(toolName)
  }
}

function fieldText(v: unknown): string {
  if (v === null || typeof v !== 'object') return String(v)
  if (Array.isArray(v) && v.length && v.every((s) => typeof s === 'string')) return v.map((s) => `- ${s}`).join('\n')
  return '```json\n' + JSON.stringify(v, null, 2) + '\n```'
}

function structuredText(input: Record<string, unknown>): string | undefined {
  const fields = Object.entries(input)
  if (!fields.length) return undefined
  return fields.map(([key, v]) => `**${key}**\n\n${fieldText(v)}`).join('\n\n')
}

export function detailFor(
  toolName: string,
  input: Record<string, unknown> | undefined,
  resolveAgent: AgentResolver = passThrough
): string | undefined {
  const i = input ?? {}
  if (toolName === 'StructuredOutput') return structuredText(i)
  if (toolName.includes('send_message_to_session'))
    return nonBlank(i.title) ? `to ${String(i.target ?? '')}` : undefined
  if (isShellTool(toolName)) return nonBlank(i.command)
  switch (toolName) {
    case 'REPL':
      return nonBlank(i.code)
    case 'ToolSearch':
    case 'WebSearch':
      return nonBlank(i.query)
    case 'WebFetch':
      return nonBlank(i.url)
    case 'SendMessage': {
      const to = nonBlank(i.to)
      return to === undefined ? undefined : `to ${resolveAgent(to)}`
    }
    case 'Artifact':
      return nonBlank(i.file_path)
    default:
      return terminalDetail(toolName, i)
  }
}

export function cardDetail(
  toolName: string,
  input: Record<string, unknown> | undefined,
  resolveAgent: AgentResolver = passThrough
): { detail?: string; recipient?: string; headline?: string; nextStep?: NextStep; codeReview?: CodeReviewCall } {
  const detail = detailFor(toolName, input, resolveAgent)
  return {
    ...(detail !== undefined ? { detail } : {}),
    ...messageParts(toolName, input, resolveAgent),
    ...cardForm(toolName, input)
  }
}

export function taskCardFields(
  kind: ActionKind,
  input: Record<string, unknown> | undefined
): { agentType?: string; prompt?: string; background?: true } {
  if (kind === 'bash') return input?.run_in_background === true ? { background: true } : {}
  if (kind !== 'task') return {}
  const agentType = nonBlank(input?.subagent_type) ?? engineAgentType(input?.engine)
  const prompt = nonBlank(input?.prompt)?.trim()
  return { ...(agentType !== undefined ? { agentType } : {}), ...(prompt !== undefined ? { prompt } : {}) }
}

export function resultLabel(kind: ActionKind, text: string): string | undefined {
  if (kind === 'message') return sendOutcome(text)
  if (!text) return undefined
  const lines = text.split('\n').filter((l) => l.length > 0).length
  switch (kind) {
    case 'read':
      return `${lines} lines`
    case 'search':
      return `${lines} matches`
    default:
      return undefined
  }
}

const MAX_RESULT_TEXT = 512_000

export function extractText(content: unknown): string {
  const text = ((): string => {
    if (typeof content === 'string') return content
    if (Array.isArray(content)) {
      return content
        .map((b) => (b?.type === 'text' && typeof b.text === 'string' ? b.text : ''))
        .join('')
    }
    return ''
  })()
  return text.length > MAX_RESULT_TEXT ? `${text.slice(0, MAX_RESULT_TEXT)}\n… [output truncated]` : text
}

const OUTPUT_KINDS: ReadonlySet<ActionKind> = new Set(['bash', 'search', 'web', 'other', 'task'])

export const showsOutput = (kind: ActionKind): boolean => OUTPUT_KINDS.has(kind)

export function isToolDenial(toolUseResult: unknown): boolean {
  return toolUseResult === 'User rejected tool use'
}
