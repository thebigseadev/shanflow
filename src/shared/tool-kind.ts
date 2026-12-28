// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionCard, ActionKind, AgentEngine } from './protocol'
import { ENGINE_IDS, ENGINE_NAME } from './engines'

export const CROSS_AGENT_TOOL = 'mcp__message-bus__run_cross_engine_agent'

export const START_WORKFLOW_TOOL = 'mcp__message-bus__start_workflow'

export const engineAgentType = (engine: unknown): string | undefined =>
  ENGINE_IDS.includes(engine as AgentEngine) ? ENGINE_NAME[engine as AgentEngine] : undefined

export const POWERSHELL_TOOL = 'PowerShell'
export const SHELL_TOOLS: readonly string[] = ['Bash', POWERSHELL_TOOL]
export const isShellTool = (tool: string): boolean => SHELL_TOOLS.includes(tool)

const KIND_BY_TOOL: Record<string, ActionKind> = {
  Read: 'read',
  Edit: 'edit',
  MultiEdit: 'edit',
  NotebookEdit: 'edit',
  Write: 'write',
  BashOutput: 'bash',
  TaskOutput: 'bash',
  Grep: 'search',
  Glob: 'search',
  WebFetch: 'web',
  WebSearch: 'web',
  Task: 'task',
  Agent: 'task',
  Monitor: 'task',
  Workflow: 'task',
  TaskStop: 'task',
  KillBash: 'task',
  KillShell: 'task',
  SendMessage: 'message',
  PushNotification: 'web',
  RemoteTrigger: 'web',
  DesignSync: 'web',
  REPL: 'bash',
  Skill: 'skill',
  [CROSS_AGENT_TOOL]: 'task',
  [START_WORKFLOW_TOOL]: 'task'
}

export const AGY_PLAN_HANDOFF_TOOL = 'exit_plan_mode'
export const AGY_PLAN_HANDBACK_TOOL = 'enter_plan_mode'
export const isPlanHandOff = (tool: string | undefined): boolean => tool === AGY_PLAN_HANDOFF_TOOL || tool === AGY_PLAN_HANDBACK_TOOL

export const SEND_SESSION_TOOL = 'mcp__message-bus__send_message_to_session'
export const START_SESSION_TOOL = 'mcp__message-bus__start_session'
export const READ_REPLY_TOOL = 'mcp__message-bus__read_session_reply'
export const STOP_SESSION_TOOL = 'mcp__message-bus__stop_session'
export const LIST_SCHEDULES_TOOL = 'mcp__message-bus__list_schedules'
export const SAVE_SCHEDULE_TOOL = 'mcp__message-bus__save_schedule'
export const DELETE_SCHEDULE_TOOL = 'mcp__message-bus__delete_schedule'
export const WRAP_UP_TOOL = 'mcp__message-bus__wrap_up'
export const UPDATE_PLAN_TOOL = 'mcp__message-bus__update_plan'
export const REPORT_CODE_REVIEW_TOOL = 'mcp__message-bus__report_code_review'
export const BROWSER_TOOL_PREFIX = 'mcp__shanflow-browser__'
export const TERMINAL_TOOL_PREFIX = 'mcp__shanflow-terminal__'
export const COMPUTER_TOOL_PREFIX = 'mcp__shanflow-computer__'
export const CHROME_TOOL_PREFIX = 'mcp__claude-in-chrome__'
export const CHROME_EXT_TOOL_PREFIX = 'mcp__shanflow-chrome__'
export const BOARD_TOOL_PREFIX = 'mcp__shanflow-board__'
export const isBoardTool = (tool: string | undefined): boolean => !!tool?.startsWith(BOARD_TOOL_PREFIX)
export const SESSION_MAP_TOOL_PREFIX = 'mcp__shanflow-session-map__'
export const isSessionMapTool = (tool: string | undefined): boolean => !!tool?.startsWith(SESSION_MAP_TOOL_PREFIX)

export function chromeToolName(toolName: string | undefined): string | undefined {
  if (toolName?.startsWith(CHROME_TOOL_PREFIX)) return toolName.slice(CHROME_TOOL_PREFIX.length)
  if (toolName?.startsWith(CHROME_EXT_TOOL_PREFIX)) return toolName.slice(CHROME_EXT_TOOL_PREFIX.length)
  return undefined
}

export function isSessionSend(toolName: string | undefined): boolean {
  return !!toolName?.includes('send_message_to_session')
}

export function isSessionStart(toolName: string | undefined): boolean {
  return toolName === START_SESSION_TOOL
}

export function classify(toolName: string): ActionKind {
  if (isSessionSend(toolName)) return 'message'
  if (isShellTool(toolName) || toolName.startsWith(TERMINAL_TOOL_PREFIX)) return 'bash'
  return KIND_BY_TOOL[toolName] ?? 'other'
}

export const isWrapUp = (tool: string | undefined): boolean => tool === WRAP_UP_TOOL

export const isTurnChromeTool = (tool: string | undefined): boolean => tool === WRAP_UP_TOOL || tool === UPDATE_PLAN_TOOL

export const isCodeReview = (tool: string | undefined): boolean => tool === REPORT_CODE_REVIEW_TOOL

export const CHECK_MERMAID_TOOL = 'mcp__diagram__check_mermaid'
const PLUMBING = new Set(['ToolSearch', CHECK_MERMAID_TOOL, SAVE_SCHEDULE_TOOL, DELETE_SCHEDULE_TOOL])
const STANDALONE = new Set(['EnterPlanMode', 'ExitPlanMode', 'EnterWorktree', 'ExitWorktree', 'AskUserQuestion', AGY_PLAN_HANDOFF_TOOL, AGY_PLAN_HANDBACK_TOOL])

export function toolSeat(tool: string): Pick<ActionCard, 'seat'> {
  if (tool === 'ImageGeneration') return { seat: 'image' }
  if (PLUMBING.has(tool)) return { seat: 'plumbing' }
  return STANDALONE.has(tool) || isBoardTool(tool) || isSessionMapTool(tool) ? { seat: 'own' } : {}
}
