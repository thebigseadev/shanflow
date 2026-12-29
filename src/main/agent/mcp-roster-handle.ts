// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionResult } from '@anthropic-ai/claude-agent-sdk'
import type { McpServerStatus } from '@shared/protocol'
import type { McpRosterHandle, McpRosterHandleParams } from '../ports'
import { APP_MCP_SERVERS } from '../app-mcp-names'
import { makeClaudeSpawn, resolveClaudeBinary, sdkSpawnEnv } from './env'
import { noPrompt } from './no-prompt'
import { namingProgram } from './mcp-program-name'
import { startClaude } from './start-claude'
import { mcpAuthenticate, mcpClearAuth } from './mcp-auth'
import { logger } from '../platform/logger'
import { isTimeout, withTimeout } from '../platform/with-timeout'

const log = logger('agent/mcp-roster')

const SETTLE_TIMEOUT_MS = 15_000
const POLL_INTERVAL_MS = 200

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

const deny = async (): Promise<PermissionResult> => ({ behavior: 'deny', message: 'Roster handle runs no tools', interrupt: false })

export function openMcpRosterHandle({ cwd, disabledMcpjson, connectorsOff, env }: McpRosterHandleParams): McpRosterHandle {
  const abort = new AbortController()
  let release: () => void = () => {}
  const closed = new Promise<void>((r) => (release = r))
  const opened = startClaude({
    prompt: noPrompt(closed),
    options: {
      cwd,
      settingSources: ['user', 'project', 'local'],
      settings: { disableAllHooks: true, disabledMcpjsonServers: disabledMcpjson, ...(connectorsOff ? { disableClaudeAiConnectors: true } : {}) },
      settingsDelivery: 'initialize',
      persistSession: false,
      canUseTool: deny,
      abortController: abort,
      pathToClaudeCodeExecutable: resolveClaudeBinary(),
      spawnClaudeCodeProcess: makeClaudeSpawn(),
      env: sdkSpawnEnv(env, 'mcp-status')
    }
  })
  void (async () => {
    try {
      for await (const _ of await opened) void _
    } catch {
    }
  })()

  const status = async (): Promise<McpServerStatus[]> =>
    (await (await opened).mcpServerStatus()).filter((s) => !APP_MCP_SERVERS.has(s.name)).map(namingProgram)

  return {
    status,
    settled: async (timeoutMs = SETTLE_TIMEOUT_MS) => {
      const deadline = Date.now() + timeoutMs
      let last: McpServerStatus[] | undefined
      while (!abort.signal.aborted) {
        try {
          last = await withTimeout(status(), deadline - Date.now())
        } catch (e) {
          if (!last || !isTimeout(e)) throw e
          break
        }
        if (!last.some((s) => s.status === 'pending') || Date.now() >= deadline) break
        await delay(POLL_INTERVAL_MS)
      }
      const roster = last ?? []
      log.debug(`roster: ${roster.map((s) => `${s.name}=${s.status}`).join(', ')}`)
      return roster
    },
    toggle: async (name, enabled) => (await opened).toggleMcpServer(name, enabled),
    reconnect: async (name) => (await opened).reconnectMcpServer(name),
    authenticate: async (name) => mcpAuthenticate(await opened, name),
    clearAuth: async (name) => mcpClearAuth(await opened, name),
    close: () => {
      release()
      void opened.then((q) => q.close()).catch(() => undefined)
      abort.abort()
    }
  }
}
