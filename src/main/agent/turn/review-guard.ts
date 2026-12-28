// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HookCallback } from '@anthropic-ai/claude-agent-sdk'
import type { AgentEvent } from '@shared/protocol'
import { APP_MCP_SERVERS } from '../../app-mcp-names'
import { readOnlyCommand } from '../../commands/read-only-command'
import type { StartTurnParams } from '../../ports'
import { REVIEW_REFUSAL } from '../../prompts/claude-review'

const LOOKS: ReadonlySet<string> = new Set(['Read', 'Grep', 'Glob', 'LS', 'NotebookRead', 'LSP', 'WebFetch', 'WebSearch', 'Bash', 'PowerShell'])

const HARMLESS: ReadonlySet<string> = new Set([
  'ToolSearch',
  'BashOutput', 'TaskOutput', 'TaskStop', 'KillShell',
  'ListMcpResourcesTool', 'ReadMcpResourceTool', 'ReadMcpResourceDirTool',
  'Agent', 'Task', 'SendMessage', 'Skill',
  'AskUserQuestion', 'EnterPlanMode', 'ExitPlanMode', 'ReportFindings', 'StructuredOutput'
])

const SHELLS: Partial<Record<string, NodeJS.Platform>> = { Bash: 'linux', PowerShell: 'win32' }

const anywhere = (): boolean => true

function onlyReads(tool: string, input: unknown): boolean {
  const shell = SHELLS[tool]
  if (shell) {
    const { command } = input as { command?: unknown }
    return typeof command === 'string' && readOnlyCommand(command, anywhere, shell)
  }
  const server = /^mcp__(.+?)__/.exec(tool)?.[1]
  return server ? APP_MCP_SERVERS.has(server) : HARMLESS.has(tool) || LOOKS.has(tool)
}

export const reviewGuard = ({ sessionId, looksFreely }: Pick<StartTurnParams, 'sessionId' | 'looksFreely'>, emit: (event: AgentEvent) => void): HookCallback => async (input) => {
  if (input.hook_event_name !== 'PreToolUse' && input.hook_event_name !== 'PreSkillShellCommand') return {}
  const { hook_event_name: hookEventName, tool_name: toolName, tool_use_id: toolUseId, agent_id: agentId } = input
  if (onlyReads(toolName, input.tool_input)) {
    return looksFreely && LOOKS.has(toolName) ? { hookSpecificOutput: { hookEventName, permissionDecision: 'allow' } } : {}
  }
  emit({
    type: 'permission.autodenied',
    sessionId,
    denial: { toolName, toolUseId, message: REVIEW_REFUSAL, reasonType: 'review', ...(agentId ? { agentId } : {}) }
  })
  return { hookSpecificOutput: { hookEventName, permissionDecision: 'deny', permissionDecisionReason: REVIEW_REFUSAL } }
}
