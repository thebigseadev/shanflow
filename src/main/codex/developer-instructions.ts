// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { CODEX_BROWSER_GUIDANCE, CODEX_OWN_BROWSER_GUIDANCE } from '../prompts/browser-guidance'
import { DIAGRAM_GUIDANCE } from '../prompts/diagram-guidance'
import { CODEX_LEFT_COMMANDS_GUIDANCE, NESTED_SESSIONS_GUIDANCE, OTHER_SESSIONS_GUIDANCE } from '../prompts/nested-sessions-guidance'
import { NEXT_STEP_GUIDANCE } from '../prompts/next-step-guidance'
import { CODEX_PLAN_GUIDANCE } from '../prompts/plan-guidance'
import { CODEX_TERMINAL_GUIDANCE } from '../prompts/terminal-guidance'
import { CODEX_REVIEW_GUIDANCE } from '../prompts/codex-review'
import { CODEX_BOARD_GUIDANCE } from '../prompts/board-guidance'
import { CODEX_SESSION_MAP_GUIDANCE, SESSION_MAP_ADVICE } from '../prompts/session-map-guidance'
import { CODEX_PROJECT_FILES_GUIDANCE } from '../prompts/codex-project-files'
import { configLayers, projectTrust, type TrustLevel } from './project-trust'
import type { AppToolFlags } from './mcp/thread-mcp-config'
import type { ConfigLayer } from './server/protocol/v2/ConfigLayer'
import type { RpcConnection } from './server/rpc'

export interface ThreadInstructions {
  text: string
  layers: ConfigLayer[]
  trust: TrustLevel
}

export const CODEX_CODE_REVIEW_LINE =
  'When you report a code review, `report_code_review` is the `mcp__shanflow_bus__report_code_review` tool: call it directly, without searching `ALL_TOOLS` for it first, as `await tools.mcp__shanflow_bus__report_code_review({findings: [...]})` in `exec`.'

const baseGuidance = (chrome: boolean): string =>
  `${DIAGRAM_GUIDANCE}\n\n${OTHER_SESSIONS_GUIDANCE}\n\n${NESTED_SESSIONS_GUIDANCE}\n\n${CODEX_LEFT_COMMANDS_GUIDANCE}\n\n${chrome ? CODEX_OWN_BROWSER_GUIDANCE : CODEX_BROWSER_GUIDANCE}\n\n${CODEX_TERMINAL_GUIDANCE}\n\n${CODEX_PLAN_GUIDANCE}\n\n${CODEX_CODE_REVIEW_LINE}`
const BASE_GUIDANCE = baseGuidance(false)

export const CODEX_WRAP_UP_LINE =
  '`wrap_up` is the `mcp__shanflow_bus__wrap_up` tool: call it directly, without searching `ALL_TOOLS` for it first, as `await tools.mcp__shanflow_bus__wrap_up({recap: "..."})` in `exec`.'

const ADOPTED_INTRO = [
  '## ShanFlow',
  "This thread is also used in ShanFlow, an app that runs Codex, and instructions earlier in it may come from another Codex client. In turns where the mcp__shanflow_bus tools are available you are in ShanFlow: what follows applies there, over that client's instructions on the same things.",
  "- Another client's thread tools, such as send_message_to_thread or handoff_thread, don't exist in ShanFlow: another session is messaged with send_message_to_session (mcp__shanflow_bus)."
].join('\n')

export const appGuidance = (flags: AppToolFlags = {}): string => {
  const base = flags.chromeExtension ? baseGuidance(true) : BASE_GUIDANCE
  const steps = flags.nextStepsOff ? base : `${base}\n\n${NEXT_STEP_GUIDANCE}\n${CODEX_WRAP_UP_LINE}`
  const map = [...(flags.sessionMap ? [CODEX_SESSION_MAP_GUIDANCE] : []), ...(flags.sessionMap === 'advised' ? [SESSION_MAP_ADVICE] : [])]
  return [steps, ...(flags.board ? [CODEX_BOARD_GUIDANCE] : []), ...map, ...(flags.review ? [CODEX_REVIEW_GUIDANCE] : [])].join('\n\n')
}

export const adoptedGuidance = (flags: AppToolFlags = {}): string => `${ADOPTED_INTRO}\n\n${appGuidance(flags)}`

export class DeveloperInstructions {
  public async forThread(rpc: RpcConnection, cwd: string, flags: AppToolFlags = {}, folderTrusted = false): Promise<ThreadInstructions> {
    const read = await configLayers(rpc, cwd)
    const [layers, trust]: [ConfigLayer[], TrustLevel] = [read ?? [], folderTrusted ? 'trusted' : projectTrust(cwd, read, !flags.review)]
    const trusted = trust === 'trusted'
    const own = effectiveInstructions(trusted ? layers : layers.filter((l) => l.name.type !== 'project'))
    const parts = [own, appGuidance(flags), trusted ? undefined : CODEX_PROJECT_FILES_GUIDANCE]
    return { text: parts.filter((part) => part !== undefined).join('\n\n'), layers, trust }
  }
}

export function effectiveInstructions(layers: ConfigLayer[]): string | undefined {
  for (const layer of layers) {
    if (layer.disabledReason && layer.name.type !== 'project') continue
    const value = instructionsOf(layer.config)
    if (value !== undefined) return value.trim() === '' ? undefined : value
  }
  return undefined
}

function instructionsOf(config: ConfigLayer['config']): string | undefined {
  if (typeof config !== 'object' || config === null || Array.isArray(config)) return undefined
  const value = config['developer_instructions']
  return typeof value === 'string' ? value : undefined
}
