// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  Options,
  CanUseTool,
  HookCallback,
  ElicitationRequest,
  McpSdkServerConfigWithInstance,
  OnElicitation
} from '@anthropic-ai/claude-agent-sdk'
import type { ModelId } from '@shared/protocol'
import {
  CROSS_AGENT_TOOL,
  START_WORKFLOW_TOOL,
  DELETE_SCHEDULE_TOOL,
  LIST_SCHEDULES_TOOL,
  READ_REPLY_TOOL,
  STOP_SESSION_TOOL,
  REPORT_CODE_REVIEW_TOOL,
  SAVE_SCHEDULE_TOOL,
  START_SESSION_TOOL,
  UPDATE_PLAN_TOOL,
  WRAP_UP_TOOL
} from '@shared/tool-kind'
import { sdkSpawnEnv, makeClaudeSpawn } from '../env'
import { CHECK_MERMAID_TOOL, createDiagramServer } from '../diagram-tool'
import { BROWSER_TOOL_RULE, CHROME_TOOL_RULE } from '../browser-tools'
import { TERMINAL_TOOL_RULE } from '../terminal-tools'
import { COMPUTER_SUBAGENT_GUARD, COMPUTER_TOOL_RULE } from '../computer-tools'
import { CHROME_EXT_SUBAGENT_GUARD, CHROME_EXT_TOOL_RULE } from '../chrome-ext-tools'
import { BOARD_TOOL_RULE } from '../board-tools'
import type { createMessageBus } from '../message-bus'
import { proxyFlagEnv } from '../proxy-route'
import type { StartTurnParams } from '../types'
import { cachePrefixOptions } from './cache-prefix'
import { diagramRepairHook } from './diagram-repair'
import { DEFAULT_STYLE } from './live-settings'

export const SDK_EFFORT = { low: 'low', medium: 'medium', high: 'high', extra: 'xhigh', max: 'high', ultra: 'xhigh', persistent: 'xhigh' } as const

export interface TurnOptionDeps {
  bypass: boolean
  sdkModel: ModelId
  canUseTool: CanUseTool
  messageBus: ReturnType<typeof createMessageBus>
  browser?: McpSdkServerConfigWithInstance | undefined
  terminal?: McpSdkServerConfigWithInstance | undefined
  computer?: McpSdkServerConfigWithInstance | undefined
  chromeExt?: McpSdkServerConfigWithInstance | undefined
  board?: McpSdkServerConfigWithInstance | undefined
  abort: AbortController
  onStderr: (chunk: string) => void
  onCompactSummary: (summary: string) => void
  onPrompt?: HookCallback
}

export function turnSpawnEnv(params: StartTurnParams): NodeJS.ProcessEnv {
  return sdkSpawnEnv(params.spawnEnv ?? {}, 'main', params.sessionName)
}

function elicitation(params: StartTurnParams): { onElicitation?: OnElicitation } {
  const elicit = params.elicit
  if (!elicit) return {}
  const onElicitation: OnElicitation = (r: ElicitationRequest, { signal }) =>
    elicit(
      {
        server: r.serverName,
        message: r.message,
        mode: r.mode === 'url' ? 'url' : 'form',
        ...(r.url ? { url: r.url } : {}),
        ...(r.requestedSchema ? { schema: r.requestedSchema } : {}),
        ...(r.title ? { title: r.title } : {})
      },
      signal
    )
  return { onElicitation }
}

type AppServers = Record<'diagram' | 'browser' | 'terminal' | 'computer' | 'chrome' | 'chromeExt' | 'board', boolean>

function allowRules(servers: AppServers): string[] {
  return [
    START_SESSION_TOOL,
    LIST_SCHEDULES_TOOL,
    SAVE_SCHEDULE_TOOL,
    DELETE_SCHEDULE_TOOL,
    WRAP_UP_TOOL,
    UPDATE_PLAN_TOOL,
    READ_REPLY_TOOL,
    STOP_SESSION_TOOL,
    REPORT_CODE_REVIEW_TOOL,
    CROSS_AGENT_TOOL,
    START_WORKFLOW_TOOL,
    ...(servers.diagram ? [CHECK_MERMAID_TOOL] : []),
    ...(servers.browser ? [BROWSER_TOOL_RULE] : []),
    ...(servers.terminal ? [TERMINAL_TOOL_RULE] : []),
    ...(servers.computer ? [COMPUTER_TOOL_RULE] : []),
    ...(servers.chrome ? [CHROME_TOOL_RULE] : []),
    ...(servers.chromeExt ? [CHROME_EXT_TOOL_RULE] : []),
    ...(servers.board ? [BOARD_TOOL_RULE] : [])
  ]
}

function subAgentGuards(computer: unknown, chromeExt: unknown): Pick<NonNullable<Options['hooks']>, 'PreToolUse'> {
  const guards = [...(computer ? [COMPUTER_SUBAGENT_GUARD] : []), ...(chromeExt ? [CHROME_EXT_SUBAGENT_GUARD] : [])]
  return guards.length ? { PreToolUse: guards } : {}
}

function extraArgs(params: StartTurnParams): Pick<Options, 'extraArgs'> {
  const args: Record<string, null> = {
    ...(params.enableFileCheckpointing !== false ? { 'replay-user-messages': null } : {}),
    ...(params.chrome ? { chrome: null } : {})
  }
  return Object.keys(args).length ? { extraArgs: args } : {}
}

function flagSettings(params: StartTurnParams): NonNullable<Options['settings']> {
  return {
    autoCompactEnabled: true,
    crossSessionInbound: 'refuse',
    ...(params.rejectedMcpjson?.length ? { disabledMcpjsonServers: params.rejectedMcpjson } : {}),
    ...(params.connectorsOff ? { disableClaudeAiConnectors: true } : {}),
    ...(params.enableWorkflows !== undefined ? { enableWorkflows: params.enableWorkflows } : {}),
    outputStyle: params.outputStyle || DEFAULT_STYLE,
    fastMode: params.fastMode === true,
    ...proxyFlagEnv(params.spawnEnv, turnSpawnEnv(params))
  }
}

export function buildTurnOptions(params: StartTurnParams, deps: TurnOptionDeps): Options {
  const { bypass, sdkModel, canUseTool, messageBus, browser, terminal, computer, chromeExt, board, abort, onStderr } = deps
  const check = params.checkDiagram
  return {
    ...cachePrefixOptions({
      cwd: params.cwd,
      model: sdkModel,
      messageBus,
      diagram: check && createDiagramServer(check),
      browser,
      terminal,
      computer,
      chromeExt,
      board,
      disallowedTools: params.disallowedMcpTools,
      skills: params.skills,
      chrome: !!params.chrome,
      nextStepsOff: !!params.nextStepsOff,
      forkedFolderNote: params.forkedFolderNote
    }),
    spawnClaudeCodeProcess: makeClaudeSpawn(onStderr),
    permissionMode: (bypass ? 'bypassPermissions' : params.permissionMode) as NonNullable<Options['permissionMode']>,
    canUseTool,
    ...elicitation(params),
    allowedTools: allowRules({ diagram: !!check, browser: !!browser, terminal: !!terminal, computer: !!computer, chrome: !!params.chrome, chromeExt: !!chromeExt, board: !!board }),
    includePartialMessages: true,
    agentProgressSummaries: true,
    perTaskStopAffordance: true,
    abortController: abort,
    thinking: { type: 'adaptive', display: 'summarized' },
    effort: SDK_EFFORT[params.thinking],
    settings: flagSettings(params),
    settingsDelivery: 'initialize',
    ...(params.enableFileCheckpointing !== false ? { enableFileCheckpointing: true } : {}),
    ...extraArgs(params),
    hooks: {
      PostCompact: [
        {
          hooks: [
            async (input) => {
              if (input.hook_event_name === 'PostCompact' && !input.agent_id)
                deps.onCompactSummary(input.compact_summary)
              return { continue: true }
            }
          ]
        }
      ],
      ...(deps.onPrompt ? { UserPromptSubmit: [{ hooks: [deps.onPrompt] }] } : {}),
      ...(check ? { Stop: [diagramRepairHook({ sessionId: params.sessionId, check, abort })] } : {}),
      ...subAgentGuards(computer, chromeExt)
    },
    ...(params.additionalDirectories?.length ? { additionalDirectories: params.additionalDirectories } : {}),
    ...(bypass ? { allowDangerouslySkipPermissions: true } : {}),
    ...(params.fallbackModel ? { fallbackModel: params.fallbackModel } : {}),
    ...(params.title ? { title: params.title } : {}),
    ...(params.resume ? { resume: params.resume } : {}),
    ...(params.resumeAt ? { resumeSessionAt: params.resumeAt, forkSession: false } : {})
  }
}
