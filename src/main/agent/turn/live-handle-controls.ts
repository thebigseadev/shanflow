// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Query } from '@anthropic-ai/claude-agent-sdk'
import type { AgentSummary, McpServerStatus, PlanUsage, SlashCommand, TaskOutputTail } from '@shared/protocol'
import { engineSlashCommands, mapAgentInfo } from '../messages'
import { APP_MCP_SERVERS } from '../../app-mcp-names'
import { mcpAuthenticate, mcpClearAuth } from '../mcp-auth'
import { namingProgram } from '../mcp-program-name'
import type { ApiActivity, PlanUsageMemory } from '../plan-usage'
import type { McpAuthCleared, McpAuthStart, RewindProbe } from '../types'
import { logger } from '../../platform/logger'

const tlog = logger('agent/turn')

interface TaskOutputHandle {
  getTaskOutput?(taskId: string): Promise<{ output: string; total_bytes: number; truncated: boolean }>
}

export interface LiveHandleDeps {
  sessionId: string
  apiActivity: ApiActivity
  planUsage: PlanUsageMemory
  skillNames: () => Set<string>
}

export class LiveHandleControls {
  public constructor(
    private readonly handle: () => Query | undefined,
    private readonly deps: LiveHandleDeps
  ) {}

  public async mcpServerStatus(): Promise<McpServerStatus[]> {
    const raw = (await this.handle()?.mcpServerStatus()) ?? []
    return raw.filter((s) => !APP_MCP_SERVERS.has(s.name)).map(namingProgram)
  }

  public async reconnectMcpServer(name: string): Promise<void> {
    await this.live().reconnectMcpServer(name)
    tlog.info(`[${this.deps.sessionId.slice(0, 8)}] MCP server '${name}' reconnected on the live handle`)
  }

  public async toggleMcpServer(name: string, enabled: boolean): Promise<void> {
    await this.live().toggleMcpServer(name, enabled)
  }

  public async mcpAuthenticate(name: string): Promise<McpAuthStart> {
    return mcpAuthenticate(this.live(), name)
  }

  public async mcpClearAuth(name: string): Promise<McpAuthCleared> {
    return mcpClearAuth(this.live(), name)
  }

  public async planUsage(): Promise<PlanUsage | null> {
    const handle = this.handle()
    if (!handle) return null
    const askedAt = Date.now()
    const apiAt = this.deps.apiActivity.lastAt()
    const res = await handle.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })
    return this.deps.planUsage.read(res, askedAt, apiAt)
  }

  public async readTaskOutput(taskId: string): Promise<TaskOutputTail | null> {
    const handle = this.handle() as (Query & TaskOutputHandle) | undefined
    if (!handle?.getTaskOutput) return null
    const r = await handle.getTaskOutput(taskId)
    return { output: r.output, totalBytes: r.total_bytes, truncated: r.truncated }
  }

  public async listCommands(): Promise<SlashCommand[]> {
    const handle = this.handle()
    if (!handle) return []
    return engineSlashCommands(await handle.supportedCommands(), this.deps.skillNames())
  }

  public async listOutputStyles(): Promise<string[]> {
    const handle = this.handle()
    if (!handle) return []
    return (await handle.reloadOutputStyles()).available_output_styles
  }

  public async skillListingTokens(): Promise<Record<string, number>> {
    const skills = (await this.handle()?.getContextUsage())?.skills?.skillFrontmatter ?? []
    return Object.fromEntries(skills.map((s) => [s.name, s.tokens]))
  }

  public async listAgents(): Promise<AgentSummary[]> {
    const handle = this.handle()
    if (!handle) return []
    return (await handle.supportedAgents()).map(mapAgentInfo)
  }

  public async rewindFiles(userMessageId: string, opts?: { dryRun?: boolean }): Promise<RewindProbe> {
    const handle = this.handle()
    if (!handle) return { canRewind: false, files: [], insertions: 0, deletions: 0 }
    const r = opts?.dryRun
      ? await handle.rewindFiles(userMessageId, { dryRun: true })
      : await handle.rewindFiles(userMessageId)
    return {
      canRewind: r.canRewind,
      files: r.filesChanged ?? [],
      insertions: r.insertions ?? 0,
      deletions: r.deletions ?? 0
    }
  }

  private live(): Query {
    const handle = this.handle()
    if (!handle) throw new Error('no live handle')
    return handle
  }
}
