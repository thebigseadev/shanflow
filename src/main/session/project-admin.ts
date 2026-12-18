// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { realpathSync } from 'fs'
import { homedir, tmpdir } from 'os'
import { basename, join } from 'path'
import {
  asProjectId,
  SCHEMA_VERSION,
  type AgentEvent,
  type BrowserSavedSite,
  type InstructionFileKey,
  type MemoryInfo,
  type PermissionRuleInfo,
  type Project,
  type ProjectAutomation,
  type ProjectVcs,
  type SandboxEdit,
  type SandboxState
} from '@shared/protocol'
import { isCodexSession } from '@shared/codex'
import type { Ports } from '../ports'
import { ExternalSessionImport, importProjectSessions } from '../history/session-import'
import { logger } from '../platform/logger'
import { claudeDirCwd, scanHistoryCatalog } from '../history/history-catalog'
import { agyHistoryDirs } from '../antigravity/local/agy-data'
import { projectsRoot } from '../transcript/location'
import { codexSessionsDir } from '../codex/rollout-watch'
import { HistorySync } from './history-sync'
import { isWithinPath } from '../platform/path-key'

const plog = logger('project-admin')

function realPathOr(path: string): string {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

export interface ProjectAdminHost {
  emit(event: AgentEvent): void
  sweepSessionState(sessionId: string): void
  discardWarmNewFor(projectId: string): void
  projectPath(projectId: string): string
  reconcileWorktrees(project: Project): Promise<boolean>
}

type ProjectAdminPorts = Pick<
  Ports,
  | 'browser'
  | 'folders'
  | 'chatStore'
  | 'interrupted'
  | 'answeredQuestions'
  | 'nestRecords'
  | 'asideRecords'
  | 'policyStore'
  | 'projectConfig'
  | 'projectStore'
  | 'savedSites'
  | 'sessionStore'
  | 'subagents'
  | 'timeline'
  | 'transcripts'
  | 'workspaceStore'
  | 'worktreeMetaStore'
> &
  Partial<Pick<Ports, 'historySync'>>

export class ProjectAdmin {
  private readonly imports: ExternalSessionImport
  private readonly checkedFolders = new Set<string>()
  public readonly history: HistorySync | undefined

  public constructor(
    private ports: ProjectAdminPorts,
    private host: ProjectAdminHost
  ) {
    this.imports = new ExternalSessionImport(ports, () => host.emit({ type: 'sessions.refreshed' }), Date.now, (cwd) => {
      this.noticeHistory(cwd)
      this.unknownFolder(cwd)
    })
    this.history =
      ports.historySync &&
      new HistorySync({
        state: ports.historySync,
        projects: ports.projectStore,
        scan: (filter) =>
          scanHistoryCatalog({
            claudeProjectsRoot: projectsRoot(),
            codexSessionsRoot: codexSessionsDir(),
            antigravityDataDirs: agyHistoryDirs(homedir(), process.env, false),
            excludeWithin: [tmpdir()],
            ...filter
          }),
        add: (path) => this.addProject(path),
        emit: (e) => host.emit(e)
      })
  }

  public importAllSessions(): void {
    for (const project of this.ports.projectStore.listProjects())
      importProjectSessions(this.ports, project)
  }

  public watchExternal(): void {
    this.imports.watch()
  }

  public unwatchExternal(): void {
    this.imports.unwatchAll()
  }

  public onEngineAvailable(): void {
    void this.imports.onEngineAvailable()
  }

  public turnSettled(sessionId: string): void {
    const session = this.ports.sessionStore.getSession(sessionId)
    if (session && isCodexSession(session)) void this.imports.background()
  }

  public listProjects(): Project[] {
    return this.ports.projectStore.listProjects()
  }

  public addProject(picked: string): Project {
    const path = realPathOr(picked)
    const existing = this.ports.projectStore.findProjectByPath(path)
    if (existing) {
      this.scanProjectSessions(existing)
      return existing
    }
    const project: Project = {
      id: asProjectId(randomUUID()),
      name: basename(path) || path,
      path,
      addedAt: Date.now(),
      workspaceId: this.ports.workspaceStore.getActiveWorkspaceId(),
      schemaVersion: SCHEMA_VERSION
    }
    this.ports.projectStore.upsertProject(project)
    this.scanProjectSessions(project)
    return project
  }

  public unknownTranscriptDir(encodedDir: string): void {
    this.unknownFolder(encodedDir)
    if (this.history?.mode() !== 'auto') return
    void claudeDirCwd(join(projectsRoot(), encodedDir)).then((cwd) => cwd && this.noticeHistory(cwd))
  }

  private noticeHistory(cwd: string): void {
    if (!isWithinPath(cwd, tmpdir())) this.history?.noticeFolder(cwd)
  }

  public unknownFolder(folder: string): void {
    if (this.checkedFolders.has(folder)) return
    this.checkedFolders.add(folder)
    void this.reconcileAll()
  }

  private async reconcileAll(): Promise<void> {
    for (const project of this.ports.projectStore.listProjects()) {
      if (!(await this.host.reconcileWorktrees(project).catch(() => false))) continue
      if (importProjectSessions(this.ports, project)) this.host.emit({ type: 'sessions.refreshed' })
      void this.imports.project(project, false)
    }
  }

  private scanProjectSessions(project: Project): void {
    setImmediate(async () => {
      await this.host.reconcileWorktrees(project).catch(() => false)
      importProjectSessions(this.ports, project)
      this.host.emit({ type: 'sessions.refreshed' })
      this.host.emit({ type: 'project.scanned', projectId: project.id })
      void this.imports.project(project, true)
    })
  }

  public renameProject(projectId: string, name: string): void {
    const p = this.ports.projectStore.getProject(projectId)
    if (!p) return
    p.name = name.trim() || p.name
    this.ports.projectStore.upsertProject(p)
  }

  public removeProject(projectId: string): void {
    for (const s of this.ports.sessionStore.listSessions().filter((s) => s.projectId === projectId)) {
      this.host.sweepSessionState(s.id)
      this.ports.chatStore.deleteConversations(s.id)
      this.ports.nestRecords?.delete(s.id)
      this.ports.asideRecords?.delete(s.id)
      if (s.agentSessionId) {
        this.ports.subagents.delete(s.agentSessionId)
        this.ports.interrupted.delete(s.agentSessionId)
        this.ports.answeredQuestions?.delete(s.agentSessionId)
      }
    }
    this.host.discardWarmNewFor(projectId)
    this.ports.timeline?.discard?.(projectId)
    this.ports.folders?.projectRemoved(projectId)
    const project = this.ports.projectStore.getProject(projectId)
    if (project) {
      this.history?.projectRemoved(project.path)
      this.ports.savedSites?.forgetProject(project.path)
      this.ports.browser
        ?.clearData(project.path)
        .catch((e: unknown) => plog.warn(`browser jar clear on removeProject failed: ${e instanceof Error ? e.message : String(e)}`))
    }
    this.ports.projectStore.deleteProject(projectId)
  }

  public browserSavedSites(projectId: string): BrowserSavedSite[] {
    return this.ports.savedSites?.list(this.host.projectPath(projectId)) ?? []
  }

  public browserForgetSite(projectId: string, host: string): BrowserSavedSite[] {
    return this.ports.savedSites?.remove(this.host.projectPath(projectId), host) ?? []
  }

  public async browserSetKeepCookies(projectId: string, on: boolean): Promise<void> {
    await this.ports.browser?.setKeepCookies(this.host.projectPath(projectId), on)
  }

  public browserSetChrome(projectId: string, on: boolean): void {
    const project = this.ports.projectStore.getProject(projectId)
    if (project) this.ports.projectStore.upsertProject({ ...project, browserChrome: on ? undefined : false })
  }

  public async browserClearData(projectId: string): Promise<void> {
    await this.ports.browser?.clearData(this.host.projectPath(projectId))
  }

  public getClaudeMd(projectId: string) {
    return this.ports.projectConfig.getClaudeMd(this.host.projectPath(projectId))
  }

  public saveClaudeMd(projectId: string, content: string): void {
    this.ports.projectConfig.saveClaudeMd(this.host.projectPath(projectId), content)
  }

  public getMemoryInfo(projectId: string): MemoryInfo {
    return this.ports.projectConfig.getMemoryInfo(this.host.projectPath(projectId))
  }

  public createInstructionFile(projectId: string, key: InstructionFileKey): string {
    return this.ports.projectConfig.createInstructionFile(this.host.projectPath(projectId), key)
  }

  public getProjectAutomation(projectId: string): ProjectAutomation {
    return this.ports.projectConfig.getProjectAutomation(this.host.projectPath(projectId))
  }

  public scaffoldConfigEntry(projectId: string, kind: 'command' | 'agent'): string {
    return this.ports.projectConfig.scaffoldConfigEntry(this.host.projectPath(projectId), kind)
  }

  public getProjectVcs(projectId: string): Promise<ProjectVcs> {
    return this.ports.projectConfig.getProjectVcs(this.host.projectPath(projectId))
  }

  public getSandboxSettings(projectId: string): Promise<SandboxState> {
    return this.ports.projectConfig.getSandbox(this.host.projectPath(projectId))
  }

  public setSandboxSettings(projectId: string, edit: SandboxEdit): Promise<SandboxState> {
    return this.ports.projectConfig.editSandbox(this.host.projectPath(projectId), edit)
  }

  public listPermissionRules(projectId: string): PermissionRuleInfo[] {
    return this.ports.policyStore.listPolicies(this.host.projectPath(projectId)).map((p) => ({
      toolName: p.toolName,
      decision: p.decision,
      ...(p.savedFrom !== undefined ? { savedFrom: p.savedFrom } : {}),
      ...(p.savedAt !== undefined ? { savedAt: p.savedAt } : {})
    }))
  }

  public removePermissionRule(projectId: string, toolName: string): PermissionRuleInfo[] {
    this.ports.policyStore.removePolicy(this.host.projectPath(projectId), toolName)
    return this.listPermissionRules(projectId)
  }
}
