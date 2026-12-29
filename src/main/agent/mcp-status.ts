// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Options, PermissionResult } from '@anthropic-ai/claude-agent-sdk'
import type { McpServerConfig, McpServerStatus } from '@shared/protocol'
import { makeClaudeSpawn, resolveClaudeBinary, sdkSpawnEnv } from './env'
import { noPrompt } from './no-prompt'
import { namingProgram } from './mcp-program-name'
import { startClaude } from './start-claude'
import { logger } from '../platform/logger'

const log = logger('agent/mcp')

const PROBE_TIMEOUT_MS = 5_000
const POLL_INTERVAL_MS = 200

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

type Probe = { name: string; config: McpServerConfig }

async function runProbe(servers: Probe[], cwd: string, timeoutMs: number): Promise<McpServerStatus[]> {
  if (servers.length === 0) return []
  const names = servers.map((s) => s.name)
  const abort = new AbortController()
  const closed = new Promise<void>((r) => abort.signal.addEventListener('abort', () => r()))
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  let last: McpServerStatus[] = []
  try {
    const handle = await startClaude({
      prompt: noPrompt(closed),
      options: {
        cwd,
        includePartialMessages: false,
        model: 'haiku',
        thinking: { type: 'disabled' },
        persistSession: false,
        abortController: abort,
        pathToClaudeCodeExecutable: resolveClaudeBinary(),
        spawnClaudeCodeProcess: makeClaudeSpawn(),
        env: sdkSpawnEnv(undefined, 'mcp-status'),
        settingSources: [],
        strictMcpConfig: true,
        mcpServers: Object.fromEntries(servers.map((s) => [s.name, s.config])) as NonNullable<Options['mcpServers']>,
        canUseTool: async (): Promise<PermissionResult> => ({
          behavior: 'deny',
          message: 'No tools needed for connection probe',
          interrupt: false
        })
      }
    })
    void (async () => {
      try {
        for await (const _ of handle as AsyncIterable<unknown>) {
          if (abort.signal.aborted) break
        }
      } catch {
      }
    })()
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline && !abort.signal.aborted) {
      try {
        const all = await handle.mcpServerStatus()
        last = all.filter((s) => names.includes(s.name)).map(namingProgram)
        if (last.length === names.length && last.every((s) => s.status !== 'pending')) break
      } catch {
      }
      await delay(POLL_INTERVAL_MS)
    }
    const byName = new Map(last.map((s) => [s.name, s]))
    const result = names.map((name) => byName.get(name) ?? { name, status: 'failed' as const })
    log.debug(`probe: ${result.map((r) => `${r.name}=${r.status}`).join(', ')}`)
    return result
  } catch {
    return names.map((name) => ({ name, status: 'failed' }))
  } finally {
    clearTimeout(timer)
    abort.abort()
  }
}

export async function testMcpServer(
  name: string,
  config: McpServerConfig,
  cwd: string
): Promise<McpServerStatus> {
  const [res] = await runProbe([{ name, config }], cwd, PROBE_TIMEOUT_MS)
  return res && res.status !== 'pending' ? res : { name, status: 'failed' }
}
