// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentRun, McpRosterHandle, Ports } from '../ports'
import { isTimeout, withTimeout } from '../platform/with-timeout'

export type McpRuntime = Pick<
  AgentRun,
  'mcpServerStatus' | 'reconnectMcpServer' | 'toggleMcpServer' | 'mcpAuthenticate' | 'mcpClearAuth'
>

export interface McpHandleSources {
  runs(projectId: string): AgentRun[]
  rejectedMcpjson(projectPath: string): Promise<string[]>
  connectorsOff(): boolean
}

const asRuntime = (h: McpRosterHandle): McpRuntime => ({
  mcpServerStatus: () => h.status(),
  reconnectMcpServer: (n) => h.reconnect(n),
  toggleMcpServer: (n, e) => h.toggle(n, e),
  mcpAuthenticate: (n) => h.authenticate(n),
  mcpClearAuth: (n) => h.clearAuth(n)
})

const MCP_CONNECT_MS = 60_000
const ONE_REQUEST_MS = 30_000
export const ENGINE_ANSWER_MS = MCP_CONNECT_MS + ONE_REQUEST_MS

async function toggle(h: McpRuntime, name: string, enabled: boolean): Promise<void> {
  if (!h.toggleMcpServer) throw new Error('no toggle')
  await withTimeout(h.toggleMcpServer(name, enabled), ENGINE_ANSWER_MS)
}

export async function toggleInSessions(sessions: McpRuntime[], names: string[], enabled: boolean): Promise<string[]> {
  const left: string[] = []
  for (const [i, name] of names.entries()) {
    const errors = await Promise.any(sessions.map((h) => toggle(h, name, enabled))).then(
      () => null,
      (e: AggregateError) => e.errors
    )
    if (errors?.some(isTimeout)) return [...left, ...names.slice(i)]
    if (errors) left.push(name)
  }
  return left
}

export async function toggleOrThrowIfSilent(h: McpRuntime, names: string[], enabled: boolean): Promise<string[]> {
  const refused: string[] = []
  for (const name of names) {
    try {
      await toggle(h, name, enabled)
    } catch (e) {
      if (isTimeout(e)) throw e
      refused.push(name)
    }
  }
  return refused
}

export class McpProjectHandles {
  private readonly shared = new Map<string, { handle: Promise<McpRosterHandle>; users: number }>()

  public constructor(
    private readonly ports: Pick<Ports, 'agent'>,
    private readonly sources: McpHandleSources
  ) {}

  public async use<T>(projectId: string, projectPath: string, call: (handle: McpRuntime) => Promise<T>): Promise<T> {
    const [first] = this.sources.runs(projectId)
    return first ? call(first) : this.useHandle(projectPath, call)
  }

  public async useHandle<T>(projectPath: string, call: (handle: McpRuntime) => Promise<T>): Promise<T> {
    const handle = this.acquire(projectPath)
    try {
      return await call(asRuntime(await handle))
    } finally {
      this.release(projectPath)
    }
  }

  private acquire(projectPath: string): Promise<McpRosterHandle> {
    let entry = this.shared.get(projectPath)
    if (!entry) {
      entry = { handle: this.open(projectPath), users: 0 }
      this.shared.set(projectPath, entry)
    }
    entry.users++
    return entry.handle
  }

  private release(projectPath: string): void {
    const entry = this.shared.get(projectPath)
    if (!entry || --entry.users > 0) return
    this.shared.delete(projectPath)
    entry.handle.then((h) => h.close(), () => {})
  }

  private async open(projectPath: string): Promise<McpRosterHandle> {
    const open = this.ports.agent.openMcpRosterHandle
    if (!open) throw new Error('no engine to reach MCP servers through')
    const disabledMcpjson = await this.sources.rejectedMcpjson(projectPath)
    const handle = open({ cwd: projectPath, disabledMcpjson, ...(this.sources.connectorsOff() ? { connectorsOff: true } : {}) })
    try {
      await handle.settled()
    } catch (e) {
      handle.close()
      throw e
    }
    return handle
  }
}
