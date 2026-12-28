// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isShellTool } from '@shared/tool-kind'

export const SANDBOX_NETWORK = 'SandboxNetworkAccess'

export interface ClaudeCard {
  summary: string
  detail: string
  kind?: 'plan'
}

function summaryOf(toolName: string, input: Record<string, unknown>): string {
  if (isShellTool(toolName)) return 'runs a command in your working directory'
  if (toolName === 'Write') return 'writes a file to your working directory'
  if (toolName === 'Edit' || toolName === 'MultiEdit') return 'edits a file'
  if (toolName === 'WebFetch' || toolName === 'WebSearch') return 'accesses the network'
  if (toolName === 'AskUserQuestion') {
    const n = Array.isArray(input.questions) ? input.questions.length : 0
    return n > 1 ? `asks you ${n} questions` : 'asks you a question'
  }
  if (toolName === 'ExitPlanMode') return 'proposes a plan'
  if (toolName === 'Workflow') return typeof input.description === 'string' && input.description ? input.description : 'runs a workflow'
  if (toolName === SANDBOX_NETWORK) return 'a sandboxed command reaches a host'
  return `uses ${toolName}`
}

const cut = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)} …` : text)

function detailOf(toolName: string, input: Record<string, unknown>): string {
  if (toolName.startsWith('mcp__')) return cut(JSON.stringify(input), 200)
  if (toolName === 'AskUserQuestion' && Array.isArray(input.questions)) {
    const asked = (input.questions as Array<Record<string, unknown>>)
      .map((q) => {
        const opts = Array.isArray(q.options)
          ? (q.options as Array<Record<string, unknown>>).map((o) => `  • ${String(o.label ?? '')}`).join('\n')
          : ''
        return [String(q.question ?? ''), opts].filter(Boolean).join('\n')
      })
      .join('\n\n')
    return cut(asked, 600)
  }
  if (toolName === 'ExitPlanMode') return typeof input.plan === 'string' ? input.plan : ''
  if (toolName === 'Workflow') return typeof input.script === 'string' ? input.script : ''
  if (typeof input.command === 'string') return `$ ${input.command}`
  if (typeof input.file_path === 'string') return String(input.file_path)
  if (typeof input.url === 'string') return String(input.url)
  if (typeof input.host === 'string') return input.host
  const socket = (input.ws as { url?: unknown } | undefined)?.url
  if (toolName === 'Monitor' && typeof socket === 'string') return socket
  return cut(JSON.stringify(input), 200)
}

export function claudeCard(toolName: string, input: Record<string, unknown>): ClaudeCard {
  return {
    summary: `${toolName} · ${summaryOf(toolName, input)}`,
    detail: detailOf(toolName, input),
    ...(toolName === 'ExitPlanMode' ? { kind: 'plan' as const } : {})
  }
}
