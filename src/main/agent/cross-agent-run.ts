// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { query, type HookCallback, type Query, type SDKCompactBoundaryMessage, type SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import type { CrossAgentOutcome, CrossAgentRunner, CrossAgentSink, CrossAgentSpec } from '../ports/cross-agent'
import { writerPath } from '../allowed-root'
import { parseSubAgentRuns } from '../history/subagent-transcripts'
import { MessageBlocks } from '../transcript/message-blocks'
import { logger } from '../platform/logger'
import { resultErrorText, resultIndicatesFailure } from './messages'
import { loginShellEnvReady, makeClaudeSpawn, resolveClaudeBinary, sdkSpawnEnv } from './env'
import { proxyFlagEnv } from './proxy-route'
import { ActionTracker, type ToolResultBlock, type ToolUseBlock } from './turn/actions'
import { SDK_EFFORT } from './turn/options'

const log = logger('agent/cross-agent')

const READ_TOOLS = ['Read', 'Glob', 'Grep']

export const READ_ONLY_REFUSAL = "This background agent only reads: it can't change files, and nobody is here to approve anything."

const onlyReads: HookCallback = async (input) =>
  'tool_name' in input && READ_TOOLS.includes(input.tool_name)
    ? {}
    : { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: READ_ONLY_REFUSAL } }

const insideFolder = (cwd: string): HookCallback => async (input) => {
  if (!('tool_name' in input)) return {}
  const args = input.tool_input as { file_path?: string; dangerouslyDisableSandbox?: boolean }
  if (READ_TOOLS.includes(input.tool_name)) return {}
  if (input.tool_name === 'Bash' && !args.dangerouslyDisableSandbox) return {}
  if (['Write', 'Edit'].includes(input.tool_name) && typeof args.file_path === 'string' && writerPath(cwd, args.file_path)) return {}
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'Only sandboxed commands and edits in the assigned folder are allowed.' } }
}

interface Usage {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number | null
  cache_creation_input_tokens?: number | null
}

const contextTokens = (u: Usage | undefined): number =>
  (u?.input_tokens ?? 0) + (u?.output_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0)

class ClaudeCrossRun {
  private readonly frames: string[] = []
  private readonly actions: ActionTracker
  private readonly blocks = new MessageBlocks()
  private readonly startedAt = Date.now()
  private tokens = 0
  private dropped = 0
  private toolUses = 0
  private lastTool: string | undefined
  private lastText = ''
  private result: { ok: boolean; text: string } | undefined

  public constructor(
    private readonly spec: CrossAgentSpec,
    private readonly sink: CrossAgentSink
  ) {
    this.actions = new ActionTracker({ emit: sink.emit, sessionId: spec.parentSessionId, cwd: spec.cwd, taskMap: new Map() })
  }

  public route(m: SDKMessage): void {
    if (m.type === 'assistant' && m.parent_tool_use_id === null) return this.assistant(m)
    if (m.type === 'user' && m.parent_tool_use_id === null) return this.user(m)
    if (m.type === 'system' && m.subtype === 'compact_boundary') return this.compacted(m.compact_metadata)
    if (m.type === 'result') this.result = resultIndicatesFailure(m) ? { ok: false, text: resultErrorText(m) ?? '' } : { ok: true, text: m.subtype === 'success' ? m.result : '' }
  }

  public outcome(stopped: boolean, failure?: string): CrossAgentOutcome {
    const history = parseSubAgentRuns(this.frames.join('\n'))[this.spec.taskId] ?? []
    const usage = this.usage()
    if (stopped) return { status: 'stopped', text: this.lastText, history, usage }
    if (this.result?.ok) return { status: 'completed', text: this.result.text || this.lastText, history, usage }
    return { status: 'failed', text: this.result?.text || failure || 'It ended without a reply.', history, usage }
  }

  private assistant(m: Extract<SDKMessage, { type: 'assistant' }>): void {
    this.record(m)
    this.tokens = contextTokens(m.message.usage as Usage) || this.tokens
    const { parentSessionId: sessionId, taskId: parentId } = this.spec
    for (const block of m.message.content) {
      const { note } = this.blocks.next(m.message.id, block.type)
      const text = block.type === 'text' ? block.text : note && block.type === 'thinking' ? block.thinking : ''
      if (text.trim()) {
        this.lastText = text
        this.sink.emit({ type: 'subagent.text', sessionId, parentId, text })
      }
      if (block.type === 'tool_use') {
        this.toolUses += 1
        this.lastTool = block.name
        this.actions.onToolUse(block as ToolUseBlock, parentId)
      }
    }
    this.sink.progress(this.usage(), this.lastTool)
  }

  private user(m: Extract<SDKMessage, { type: 'user' }>): void {
    this.record(m)
    const content = m.message.content
    if (!Array.isArray(content)) return
    for (const block of content) if (block.type === 'tool_result') this.actions.onToolResult(block as ToolResultBlock, m.tool_use_result)
  }

  private compacted({ pre_tokens: pre, post_tokens: post = 0 }: SDKCompactBoundaryMessage['compact_metadata']): void {
    this.dropped += Math.max(0, pre - post)
    this.tokens = post
  }

  private record(m: SDKMessage): void {
    this.frames.push(JSON.stringify({ ...m, parent_tool_use_id: this.spec.taskId }))
  }

  private usage() {
    return { totalTokens: this.tokens + this.dropped, toolUses: this.toolUses, durationMs: Date.now() - this.startedAt }
  }
}

const STOP_GRACE_MS = 3_000

async function interruptThenAbort(handle: Query | undefined, abort: AbortController): Promise<void> {
  await Promise.race([handle?.interrupt().catch(() => undefined), new Promise((r) => setTimeout(r, STOP_GRACE_MS))])
  abort.abort()
}

export async function runClaudeCrossAgent(spec: CrossAgentSpec, sink: CrossAgentSink): Promise<CrossAgentOutcome> {
  const run = new ClaudeCrossRun(spec, sink)
  if (spec.signal.aborted) return run.outcome(true)
  const abort = new AbortController()
  let handle: Query | undefined
  const stop = (): void => void interruptThenAbort(handle, abort)
  spec.signal.addEventListener('abort', stop, { once: true })
  let stderr = ''
  try {
    await loginShellEnvReady()
    if (spec.signal.aborted) return run.outcome(true)
    const env = sdkSpawnEnv(spec.spawnEnv, 'main')
    handle = query({
      prompt: spec.prompt,
      options: {
        cwd: spec.cwd,
        model: spec.model,
        persistSession: false,
        systemPrompt: { type: 'preset', preset: 'claude_code' },
        settingSources: ['user', 'project', 'local'],
        strictMcpConfig: true,
        mcpServers: {},
        tools: spec.writes ? [...READ_TOOLS, 'Edit', 'Write', 'Bash'] : READ_TOOLS,
        permissionMode: spec.writes ? 'acceptEdits' : 'default',
        canUseTool: async () => ({ behavior: 'deny', message: spec.writes ? 'Background agents cannot ask for approval.' : READ_ONLY_REFUSAL }),
        hooks: { PreToolUse: [{ hooks: [spec.writes ? insideFolder(spec.cwd) : onlyReads] }] },
        ...(spec.writes && { sandbox: { enabled: true, excludedCommands: [], failIfUnavailable: true, allowUnsandboxedCommands: false, autoAllowBashIfSandboxed: true, filesystem: { allowWrite: spec.gitRoots ?? [] } } }),
        settings: proxyFlagEnv(spec.spawnEnv, env),
        settingsDelivery: 'initialize',
        thinking: { type: 'adaptive', display: 'summarized' },
        effort: SDK_EFFORT[spec.effort],
        abortController: abort,
        pathToClaudeCodeExecutable: resolveClaudeBinary(),
        spawnClaudeCodeProcess: makeClaudeSpawn((chunk) => (stderr = (stderr + chunk).slice(-2000))),
        env
      }
    })
    for await (const m of handle) run.route(m)
    return run.outcome(spec.signal.aborted)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (!spec.signal.aborted) log.warn(`[${spec.parentSessionId.slice(0, 8)}] cross agent ${spec.taskId} failed: ${message}`, stderr.trim())
    return run.outcome(spec.signal.aborted, message)
  } finally {
    spec.signal.removeEventListener('abort', stop)
  }
}

export const claudeCrossAgents: CrossAgentRunner = { runCrossAgent: runClaudeCrossAgent }
