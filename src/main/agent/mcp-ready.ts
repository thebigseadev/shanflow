// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { APP_MCP_SERVERS } from '../app-mcp-names'
import { withTimeout } from '../platform/with-timeout'

export interface McpStatusLite {
  name: string
  status: string
}

export type McpReadyOutcome = 'ready' | 'aborted' | 'timeout'

export const MCP_READY_TIMEOUT_MS = 30000
export const MCP_READY_POLL_MS = 200
export const MCP_READY_MIN_MS = 600

export function mcpGateNeeded(env: NodeJS.ProcessEnv): boolean {
  const search = (env.ENABLE_TOOL_SEARCH ?? '').toLowerCase()
  return search === 'false' || search === '0' || search.startsWith('auto') || !!env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS
}

export const STUCK_MCP_SERVERS = new Set<string>()

export interface WaitForMcpReadyDeps {
  getStatus: () => Promise<McpStatusLite[] | null | undefined>
  aborted: () => boolean
  expected?: string[]
  now?: () => number
  delay?: (ms: number) => Promise<void>
  timeoutMs?: number
  pollMs?: number
  minMs?: number
  log?: (msg: string) => void
  stuck?: Set<string>
}

interface Poll {
  ext: McpStatusLite[]
  missing: string[]
  pending: string[]
  key: string
}

function readPoll(statuses: McpStatusLite[], expected: string[], stuck: Set<string>): Poll {
  const ext = statuses.filter((s) => !APP_MCP_SERVERS.has(s.name))
  const settled = new Set(ext.filter((s) => s.status !== 'pending').map((s) => s.name))
  for (const n of settled) stuck.delete(n)
  return {
    ext,
    missing: expected.filter((n) => !settled.has(n)),
    pending: ext.filter((s) => s.status === 'pending' && !stuck.has(s.name)).map((s) => s.name),
    key: ext
      .map((s) => `${s.name}:${s.status}`)
      .sort()
      .join('|')
  }
}

function settledOn(poll: Poll, last: Poll | null): boolean {
  if (poll.missing.length) return false
  return poll.ext.length === 0 || (poll.pending.length === 0 && poll.key === last?.key)
}

function timedOut(last: Poll | null, expected: string[], stuck: Set<string>, log?: (msg: string) => void): McpReadyOutcome {
  const missing = last?.missing ?? expected
  for (const n of [...(last?.pending ?? []), ...missing]) stuck.add(n)
  log?.(`MCP gate timed out — last=[${last?.key ?? ''}] missing=[${missing.join('|')}]`)
  return 'timeout'
}

export async function waitForMcpReady(deps: WaitForMcpReadyDeps): Promise<McpReadyOutcome> {
  const now = deps.now ?? Date.now
  const delay = deps.delay ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const pollMs = deps.pollMs ?? MCP_READY_POLL_MS
  const minMs = deps.minMs ?? MCP_READY_MIN_MS
  const start = now()
  const deadline = start + (deps.timeoutMs ?? MCP_READY_TIMEOUT_MS)
  const stuck = deps.stuck ?? new Set<string>()
  const expected = (deps.expected ?? []).filter((n) => !APP_MCP_SERVERS.has(n) && !stuck.has(n))
  let last: Poll | null = null
  if (stuck.size) deps.log?.(`MCP gate not waiting for [${[...stuck].join('|')}] (timed out before)`)

  while (now() < deadline) {
    if (deps.aborted()) return 'aborted'
    let statuses: McpStatusLite[]
    try {
      statuses = (await withTimeout(deps.getStatus(), deadline - now())) ?? []
    } catch {
      await delay(pollMs)
      continue
    }
    const poll = readPoll(statuses, expected, stuck)
    if (settledOn(poll, last) && now() - start >= minMs) {
      if (poll.ext.length) deps.log?.(`MCP settled before first prompt: [${poll.key}]`)
      return 'ready'
    }
    if (poll.ext.length || poll.missing.length) last = poll
    await delay(pollMs)
  }
  return timedOut(last, expected, stuck, deps.log)
}
