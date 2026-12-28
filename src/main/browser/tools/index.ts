// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type {
  AppToolDef,
  AppToolRefusals,
  AppToolReply,
  AppToolServer,
  BrowserPort,
  BrowserToolContext,
  BrowserTurn
} from '../../ports'
import { BROWSER_SERVER } from '../../app-mcp-names'
import { opensSites } from '../site-access'
import { BrowserToolError, browserError } from '../errors'
import { shownText } from '../project-url'
import { computer } from './computer-tool'
import type { BrowserToolDeps, BrowserToolSpec, ToolOutput } from './context'
import { readConsoleMessages, readNetworkRequests } from './devtools-tools'
import { tabContext, withFooter } from './footer'
import { navigate, previewStart, tabsClose, tabsContext, tabsCreate, tabsSelect } from './page-tools'
import { find, formInput, getPageText, readPage } from './read-tools'
import { resizeWindow } from './resize-tool'
import { fileUpload } from './upload-tool'
import { javascriptTool } from './script-tool'

export type { BrowserToolDeps } from './context'

export const BROWSER_TOOLS: readonly BrowserToolSpec[] = [
  previewStart,
  navigate,
  computer,
  readPage,
  find,
  getPageText,
  formInput,
  fileUpload,
  tabsContext,
  tabsCreate,
  tabsSelect,
  tabsClose,
  readConsoleMessages,
  readNetworkRequests,
  resizeWindow,
  javascriptTool
]

const BY_NAME = new Map<string, BrowserToolSpec>(BROWSER_TOOLS.map((spec) => [spec.name, spec]))

const TOOL_DEFS: readonly AppToolDef[] = BROWSER_TOOLS.map((spec) => ({
  name: spec.name,
  description: spec.description,
  shape: spec.shape,
  annotations: spec.annotations,
  alwaysLoad: true
}))

const REFUSALS: AppToolRefusals = {
  child: 'Only the main conversation can use the browser. Return what you want done in it.',
  detached: 'The browser is not available right now.'
}

interface ToolCall {
  origin: string
  tool: string
  args: Record<string, unknown>
  signal: AbortSignal
}

export function browserToolServer(port: BrowserPort, deps: BrowserToolDeps): AppToolServer {
  return {
    name: BROWSER_SERVER,
    tools: TOOL_DEFS,
    refusals: REFUSALS,
    call: (origin, tool, args, signal) => callTool(port, deps, { origin, tool, args, signal })
  }
}

async function callTool(port: BrowserPort, deps: BrowserToolDeps, call: ToolCall): Promise<AppToolReply> {
  let reply: AppToolReply
  try {
    const out = await runTool(port, deps, call)
    reply = { text: out.text, ...(out.image ? { images: [out.image] } : {}) }
  } catch (e) {
    const failure = asToolError(e, call.signal)
    reply = { text: failure.message, error: failure.errorClass }
  }
  const text = shownText([reply.text, ...port.agent.notes(call.origin)].filter(Boolean).join('\n'))
  return { ...reply, text: withFooter(text, tabContext(port.agent.pages(call.origin, deps.modeOf(call.origin) === 'bypass' || deps.looksFreely(call.origin)))) }
}

async function runTool(port: BrowserPort, deps: BrowserToolDeps, call: ToolCall): Promise<ToolOutput> {
  const spec = BY_NAME.get(call.tool)
  if (!spec) throw browserError.badInput(`There is no browser tool named ${call.tool}.`)
  const turn = port.turnOf(call.origin)
  if (!turn) throw browserError.noTurn()
  const parsed = z.object(spec.shape).safeParse(call.args)
  if (!parsed.success) throw browserError.badInput(z.prettifyError(parsed.error))
  const mode = deps.modeOf(call.origin)
  if (mode === 'plan' && !spec.planSafe(parsed.data)) throw browserError.planMode()
  const bypass = mode === 'bypass' || (deps.looksFreely(call.origin) && spec.planSafe(parsed.data))
  return await spec.run({ ...contextOf(deps, call, turn), bypass, opensSites: opensSites(mode) }, parsed.data, port.agent)
}

function contextOf(
  deps: BrowserToolDeps,
  call: ToolCall,
  turn: BrowserTurn
): Omit<BrowserToolContext, 'bypass' | 'opensSites'> {
  const signal = AbortSignal.any([call.signal, turn.signal])
  return {
    sessionId: call.origin,
    turnId: turn.id,
    engine: deps.engineOf(call.origin),
    signal,
    askSite: (site, op) => deps.askSite(call.origin, { ...site, tool: call.tool }, AbortSignal.any([signal, op])),
    askScript: (script, op) => deps.askScript(call.origin, script, AbortSignal.any([signal, op])),
    askUpload: async (upload, op) =>
      (await deps.askUpload(call.origin, upload, AbortSignal.any([signal, op]))) !== 'deny'
  }
}

function asToolError(e: unknown, signal: AbortSignal): BrowserToolError {
  if (e instanceof BrowserToolError) return e
  if (signal.aborted) return browserError.stopped()
  throw e
}
