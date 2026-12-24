// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionEngine } from '@shared/codex'
import { isExternalEngine } from '@shared/engines'
import {
  sessionRoot,
  type AgentEngine,
  type EngineScope,
  type McpAuthOutcome,
  type McpConfigScope,
  type McpServerEdit,
  type McpRoster,
  type McpRosterRead,
  type McpServerConfig,
  type McpServerFull,
  type McpServerStatus
} from '@shared/protocol'
import type { AgentRun } from '../ports'
import type { Ports } from '../ports'
import { McpRosterReader } from './mcp-roster-reader'
import { noRoster, portOf, type OwnRoster } from './mcp-own-roster'
import type { McpApprovalCache } from './mcp-approval-cache'
import { McpProjectHandles, toggleInSessions, toggleOrThrowIfSilent } from './mcp-project-handles'
import { watchSwitches } from './mcp-switch-saved'
import { McpProjectAuth } from './mcp-project-auth'
import { McpEngineConfigs } from './mcp-engine-configs'
import { spawnRejectedMcpjson } from '../mcp/mcpjson-spawn-gate'
import { projectApproval } from '../mcp/project-approval'
import { withTimeout } from '../platform/with-timeout'

const mayRun = (s: McpServerFull): boolean => s.scope !== 'project' || s.approval?.state === 'approved'

const MCP_STATUS_TIMEOUT_MS = 3_000
const MCP_RECONNECT_TIMEOUT_MS = 10_000

export interface McpHost {
  projectPath(projectId: string): string
  activeRun(sessionId: string): AgentRun | undefined
  parkedRun(sessionId: string): AgentRun | undefined
  evictParked(sessionId: string): void
  projectRuns(projectId: string): AgentRun[]
  allRuns(): AgentRun[]
  discardWarmNew(projectId: string): void
}

type McpCoordinatorPorts = Pick<
  Ports,
  'projectConfig' | 'agent' | 'projectStore' | 'settings' | 'urlOpener' | 'sessionStore' | 'mcpRosters' | 'mcpConfigs' | 'usage' | 'providers'
>

export class McpCoordinator {
  private readonly rosterReader: McpRosterReader
  private readonly handles: McpProjectHandles
  private readonly auth: McpProjectAuth
  public readonly engineConfigs: McpEngineConfigs

  public constructor(
    private ports: McpCoordinatorPorts,
    private host: McpHost,
    private readonly approvals: McpApprovalCache
  ) {
    const connectorsOff = (): boolean => ports.settings.getSettings().claudeAiConnectors === false
    this.rosterReader = new McpRosterReader(ports, {
      projectPath: (id) => host.projectPath(id),
      approval: (path) => approvals.refresh(path),
      sessionStatus: (id) => this.mcpStatus(id),
      sessionDisabled: (id) => ports.sessionStore.getSession(id)?.options?.mcpOff ?? [],
      connectorsOff
    })
    this.handles = new McpProjectHandles(ports, {
      runs: (id) => host.projectRuns(id),
      connectorsOff,
      rejectedMcpjson: async (path) => {
        const declared = ports.projectConfig.listMcpServers(path).filter((s) => s.scope === 'project')
        return spawnRejectedMcpjson(declared.map((s) => s.name), await approvals.refresh(path))
      }
    })
    this.auth = new McpProjectAuth(this.handles, () => host.allRuns(), ports.urlOpener)
    this.engineConfigs = new McpEngineConfigs(ports)
  }

  public roster(projectId: string, scope?: EngineScope, read?: McpRosterRead): Promise<McpRoster> {
    const own = this.ownRoster(scope)
    if (own) return own.port ? own.port.roster(own.cwd, own.thread, read) : Promise.resolve(noRoster(own.engine))
    return this.rosterReader.roster(projectId, typeof scope === 'string' ? scope : undefined, read)
  }

  public codexRoster(projectId: string): Promise<McpRoster | null> {
    return this.ports.mcpRosters?.codex?.roster(this.host.projectPath(projectId)) ?? Promise.resolve(null)
  }

  public async setProjectMcpServerEnabled(projectId: string, name: string, enabled: boolean, scope?: EngineScope): Promise<void> {
    const own = this.ownRoster(scope)
    if (own) return portOf(own).setEnabled(own.cwd, name, enabled, own.thread)
    const refused = await this.toggle(projectId, this.host.projectPath(projectId), [name], enabled)
    this.host.discardWarmNew(projectId)
    if (refused.length) throw new Error(`Claude Code refused to turn ${name} ${enabled ? 'on' : 'off'}`)
  }

  public async signInMcpServer(projectId: string, name: string, scope?: EngineScope): Promise<McpAuthOutcome> {
    const own = this.ownRoster(scope)
    if (own) return portOf(own).signIn(own.cwd, name, own.thread)
    const outcome = await this.auth.signIn(projectId, this.host.projectPath(projectId), name)
    this.host.discardWarmNew(projectId)
    return outcome
  }

  public async signOutMcpServer(projectId: string, name: string): Promise<McpAuthOutcome> {
    const outcome = await this.auth.signOut(projectId, this.host.projectPath(projectId), name)
    this.host.discardWarmNew(projectId)
    return outcome
  }

  public async reconnectProjectMcpServer(projectId: string, name: string): Promise<McpServerStatus | null> {
    const status = await this.auth.reconnect(projectId, this.host.projectPath(projectId), name)
    this.host.discardWarmNew(projectId)
    return status
  }

  private async toggle(projectId: string, projectPath: string, names: string[], enabled: boolean): Promise<string[]> {
    const unsaved = watchSwitches(() => this.ports.projectConfig.readEngineDisabledMcp(projectPath), enabled)
    const runs = this.host.projectRuns(projectId)
    const left = runs.length ? await unsaved(await toggleInSessions(runs, names, enabled)) : names
    if (!left.length) return []
    return unsaved(await this.handles.useHandle(projectPath, (h) => toggleOrThrowIfSilent(h, left, enabled)))
  }

  public async migrateOverrides(projectId: string): Promise<void> {
    const project = this.ports.projectStore.getProject(projectId)
    if (!project || project.mcpOverridesMigratedAt) return
    const legacy = this.ports.projectConfig.readMcpOverrides(project.path)
    const refused = legacy.length ? await this.toggle(projectId, project.path, legacy, false) : []
    const moved = legacy.filter((n) => !refused.includes(n))
    const current = this.ports.projectStore.getProject(projectId)
    if (current)
      this.ports.projectStore.upsertProject({
        ...current,
        mcpOverridesMigratedAt: Date.now(),
        ...(moved.length ? { mcpMovedOff: moved } : {})
      })
  }

  public primeApproval(projectId: string): void {
    void this.approvals.refresh(this.host.projectPath(projectId))
  }

  public mcpMoveNotice(projectId: string): string[] {
    return this.ports.projectStore.getProject(projectId)?.mcpMovedOff ?? []
  }

  public dismissMcpMoveNotice(projectId: string): void {
    const project = this.ports.projectStore.getProject(projectId)
    if (project?.mcpMovedOff) this.ports.projectStore.upsertProject({ ...project, mcpMovedOff: undefined })
  }

  public async listMcpServerConfigs(projectId: string): Promise<McpServerFull[]> {
    const path = this.host.projectPath(projectId)
    return this.withApproval(path, this.ports.projectConfig.listMcpServerConfigs(path))
  }

  private async withApproval<T extends McpServerFull>(path: string, rows: T[]): Promise<T[]> {
    const approval = await this.approvals.refresh(path)
    return rows.map((s) => (s.scope === 'project' ? { ...s, approval: projectApproval(s.name, approval) } : s))
  }

  public async saveMcpServer(projectId: string, edit: McpServerEdit): Promise<void> {
    const path = this.host.projectPath(projectId)
    const { scope, name, config, before } = edit
    const servers = await this.listMcpServerConfigs(projectId)
    const same = before?.name === name && before.scope === scope
    if (!same && servers.some((s) => s.scope === scope && s.name === name))
      throw new Error(`A ${scope} server named “${name}” already exists.`)
    await this.ports.projectConfig.saveMcpServer(path, scope, name, config)
    this.rosterReader.forget(before ? [name, before.name] : [name])
    if (!before && !servers.some((s) => s.scope === scope && s.name === name)) this.ports.usage?.count('extension.added', { extension: 'mcp' })
    if (scope === 'project') await this.approvals.decide(path, name, 'approve')
    if (before && !same) {
      await this.ports.projectConfig.removeMcpServer(path, before.scope, before.name)
      if (before.scope === 'project') await this.approvals.decide(path, before.name, 'forget')
      this.discardStaleWarm(projectId, before.scope)
    }
    this.discardStaleWarm(projectId, scope)
  }

  public async removeMcpServer(projectId: string, scope: McpConfigScope, name: string): Promise<void> {
    const path = this.host.projectPath(projectId)
    await this.ports.projectConfig.removeMcpServer(path, scope, name)
    this.rosterReader.forget([name])
    if (scope === 'project') await this.approvals.decide(path, name, 'forget')
    this.discardStaleWarm(projectId, scope)
  }

  public async setMcpServerApproval(projectId: string, name: string, approved: boolean): Promise<void> {
    await this.approvals.decide(this.host.projectPath(projectId), name, approved ? 'approve' : 'reject')
    this.host.discardWarmNew(projectId)
  }

  private discardStaleWarm(projectId: string, scope: McpConfigScope): void {
    const ids = scope === 'user' ? this.ports.projectStore.listProjects().map((p) => p.id) : [projectId]
    for (const id of ids) this.host.discardWarmNew(id)
  }

  public async mcpStatus(sessionId: string): Promise<McpServerStatus[] | null> {
    const live = this.host.activeRun(sessionId)
    const run = live ?? this.host.parkedRun(sessionId)
    if (!run?.mcpServerStatus) return null
    try {
      return await withTimeout(run.mcpServerStatus(), MCP_STATUS_TIMEOUT_MS)
    } catch {
      if (!live) this.host.evictParked(sessionId)
      return null
    }
  }

  public async reconnectMcpServer(sessionId: string, name: string): Promise<McpServerStatus | null> {
    const run = this.host.activeRun(sessionId) ?? this.host.parkedRun(sessionId)
    if (!run?.reconnectMcpServer || !run.mcpServerStatus) return null
    try {
      await withTimeout(run.reconnectMcpServer(name), MCP_RECONNECT_TIMEOUT_MS)
      const all = await withTimeout(run.mcpServerStatus(), MCP_STATUS_TIMEOUT_MS)
      return all.find((s) => s.name === name) ?? { name, status: 'failed' }
    } catch {
      return null
    }
  }

  public async testMcpServer(projectId: string, scope: McpConfigScope, name: string): Promise<McpServerStatus> {
    const path = this.host.projectPath(projectId)
    const found = (await this.listMcpServerConfigs(projectId)).find((s) => s.name === name && s.scope === scope)
    if (!found || !mayRun(found)) return { name, status: 'failed' }
    return this.ports.agent.testMcpServer(name, found.config, path)
  }

  private ownRoster(scope: EngineScope | undefined): OwnRoster | undefined {
    if (scope === undefined || typeof scope === 'string') return this.sessionRoster(scope)
    return this.external(scope.engine, this.host.projectPath(scope.projectId))
  }

  private sessionRoster(sessionId: string | undefined): OwnRoster | undefined {
    const session = this.ports.mcpRosters && sessionId !== undefined ? this.ports.sessionStore.getSession(sessionId) : undefined
    return session && this.external(sessionEngine(session), sessionRoot(session), session.agentSessionId)
  }

  private external(engine: AgentEngine, cwd: string, thread?: string): OwnRoster | undefined {
    return isExternalEngine(engine) ? { engine, port: this.ports.mcpRosters?.[engine], cwd, thread } : undefined
  }
}
