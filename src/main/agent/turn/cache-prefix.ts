// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpSdkServerConfigWithInstance, Options } from '@anthropic-ai/claude-agent-sdk'
import type { ModelId } from '@shared/protocol'
import { WRAP_UP_TOOL } from '@shared/tool-kind'
import { CHECK_MERMAID_GUIDANCE, DIAGRAM_GUIDANCE } from '../../prompts/diagram-guidance'
import { CLAUDE_NESTED_SESSIONS_GUIDANCE, OTHER_SESSIONS_GUIDANCE } from '../../prompts/nested-sessions-guidance'
import { CLAUDE_CHROME_GUIDANCE, CLAUDE_OWN_BROWSER_GUIDANCE } from '../../prompts/browser-guidance'
import { CLAUDE_TERMINAL_GUIDANCE } from '../../prompts/terminal-guidance'
import { CLAUDE_FILE_EDIT_GUIDANCE } from '../../prompts/file-edit-guidance'
import { NEXT_STEP_GUIDANCE } from '../../prompts/next-step-guidance'
import { CLAUDE_PLAN_GUIDANCE } from '../../prompts/plan-guidance'
import { CLAUDE_BOARD_GUIDANCE } from '../../prompts/board-guidance'
import { CLAUDE_SESSION_MAP_GUIDANCE, SESSION_MAP_ADVICE } from '../../prompts/session-map-guidance'
import { CLAUDE_REVIEW_GUIDANCE } from '../../prompts/claude-review'
import { BOARD_SERVER, BROWSER_SERVER, CHROME_EXT_SERVER, COMPUTER_SERVER, DIAGRAM_SERVER, MESSAGE_BUS_SERVER, SESSION_MAP_SERVER, TERMINAL_SERVER } from '../../app-mcp-names'
import { resolveClaudeBinary } from '../env'
import type { createMessageBus } from '../message-bus'

export type CachePrefixOptions = Pick<
  Options,
  | 'cwd'
  | 'model'
  | 'systemPrompt'
  | 'settingSources'
  | 'mcpServers'
  | 'pathToClaudeCodeExecutable'
  | 'disallowedTools'
  | 'skills'
  | 'tools'
>

export interface CachePrefixInputs {
  cwd: string
  model: ModelId
  messageBus: ReturnType<typeof createMessageBus>
  diagram?: McpSdkServerConfigWithInstance | undefined
  browser?: McpSdkServerConfigWithInstance | undefined
  terminal?: McpSdkServerConfigWithInstance | undefined
  computer?: McpSdkServerConfigWithInstance | undefined
  chromeExt?: McpSdkServerConfigWithInstance | undefined
  board?: McpSdkServerConfigWithInstance | undefined
  sessionMap?: McpSdkServerConfigWithInstance | undefined
  mapAdvice?: boolean | undefined
  disallowedTools?: string[] | undefined
  skills?: string[] | undefined
  chrome?: boolean | undefined
  nextStepsOff?: boolean | undefined
  forkedFolderNote?: string | undefined
  review?: boolean | undefined
}

export const APP_PROMPT_APPEND =
  'This app shows images in your replies. When an image file would help the user — a screenshot, rendered output — you can show it inline with markdown image syntax and its absolute path, e.g. ![Login page](/absolute/path/login.png). Local image files are shown; web image URLs are not.' +
  " The app shows MCP server connection and sign-in status in its own UI, so don't mention MCP servers that failed to connect or need authorization unless the user's request needs one of them." +
  ` ${DIAGRAM_GUIDANCE} ${CHECK_MERMAID_GUIDANCE}` +
  `\n\n${CLAUDE_TERMINAL_GUIDANCE}` +
  `\n\n${CLAUDE_FILE_EDIT_GUIDANCE}` +
  `\n\n${OTHER_SESSIONS_GUIDANCE}\n\n${CLAUDE_NESTED_SESSIONS_GUIDANCE}`

export const ENGINE_SCHEDULER_TOOLS = ['ScheduleWakeup', 'RemoteTrigger']

export const ENGINE_PLAN_TOOLS = ['TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet']

export const SESSION_TOOLS = ['preset:default', 'Grep', 'Glob']

function promptAppend(inputs: CachePrefixInputs): string {
  return [
    APP_PROMPT_APPEND,
    CLAUDE_PLAN_GUIDANCE,
    ...(inputs.nextStepsOff ? [] : [NEXT_STEP_GUIDANCE]),
    ...(inputs.chrome ? [CLAUDE_CHROME_GUIDANCE] : []),
    ...(inputs.chromeExt ? [CLAUDE_OWN_BROWSER_GUIDANCE] : []),
    ...(inputs.board ? [CLAUDE_BOARD_GUIDANCE] : []),
    ...(inputs.sessionMap ? [CLAUDE_SESSION_MAP_GUIDANCE] : []),
    ...(inputs.mapAdvice ? [SESSION_MAP_ADVICE] : []),
    ...(inputs.review ? [CLAUDE_REVIEW_GUIDANCE] : []),
    ...(inputs.forkedFolderNote ? [inputs.forkedFolderNote] : [])
  ].join('\n\n')
}

export function cachePrefixOptions(inputs: CachePrefixInputs): CachePrefixOptions {
  return {
    cwd: inputs.cwd,
    model: inputs.model,
    systemPrompt: {
      type: 'preset' as const,
      preset: 'claude_code' as const,
      append: promptAppend(inputs)
    },
    settingSources: ['user', 'project', 'local'],
    mcpServers: {
      [MESSAGE_BUS_SERVER]: inputs.messageBus,
      ...(inputs.diagram ? { [DIAGRAM_SERVER]: inputs.diagram } : {}),
      ...(inputs.browser ? { [BROWSER_SERVER]: inputs.browser } : {}),
      ...(inputs.terminal ? { [TERMINAL_SERVER]: inputs.terminal } : {}),
      ...(inputs.computer ? { [COMPUTER_SERVER]: inputs.computer } : {}),
      ...(inputs.chromeExt ? { [CHROME_EXT_SERVER]: inputs.chromeExt } : {}),
      ...(inputs.board ? { [BOARD_SERVER]: inputs.board } : {}),
      ...(inputs.sessionMap ? { [SESSION_MAP_SERVER]: inputs.sessionMap } : {})
    },
    pathToClaudeCodeExecutable: resolveClaudeBinary(),
    tools: SESSION_TOOLS,
    disallowedTools: [
      ...ENGINE_SCHEDULER_TOOLS,
      ...ENGINE_PLAN_TOOLS,
      ...(inputs.nextStepsOff ? [WRAP_UP_TOOL] : []),
      ...(inputs.disallowedTools ?? [])
    ],
    ...(inputs.skills !== undefined ? { skills: inputs.skills } : {})
  }
}
