// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { basename } from 'path'
import {
  asProjectId,
  SCHEMA_VERSION,
  type AgentEvent,
  type BrowserSavedSite,
  type ClaudeRule,
  type InstructionFileKey,
  type MemoryInfo,
  type PermissionRuleInfo,
  type Project,
  type ProjectBrowserPick,
  type ProjectVcs,
  type RuleVerdict,
  type SandboxEdit,
  type SandboxState
} from '@shared/protocol'
import { isCodexSession } from '@shared/codex'
import { folderQuestionOn } from '@shared/folder-question'
import type { Ports } from '../ports'
import { ExternalSessionImport, importProjectSessions } from '../history/session-import'
import { nativeRealpathOr } from '../platform/checkout-roots'
import { logger } from '../platform/logger'
import { FOLDER_QUESTION_OFF } from './folder-question-off'
import { FolderTrust, type FolderTrustRules } from './folder-trust'

const plog = logger('project-admin')

export interface ProjectAdminHost {
  emit(event: AgentEvent): void
  sweepSessionState(sessionId: string): void
  discardWarmNewFor(projectId: string): void
  projectPath(projectId: string): string
  reconcileWorktrees(project: Project): Promise<boolean>
  freeWorktrees(project: Project): void
}

type ProjectAdminPorts = Pick<
  Ports,
  | 'agent'
  | 'browser'
  | 'claudeRules'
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
  | 'settings'
  | 'subagents'
  | 'timeline'
  | 'transcripts'
  | 'workspaceStore'
  | 'worktreeMetaStore'
>

export class ProjectAdmin {
  public readonly trust: FolderTrustRules
  private readonly imports: ExternalSessionImport
  private readonly checkedFolders = new Set<string>()

  public constructor(
    private ports: ProjectAdminPorts,
    private host: ProjectAdminHost
  ) {
    this.trust = folderQuestionOn(process.env) ? new FolderTrust(ports) : FOLDER_QUESTION_OFF
    this.imports = new ExternalSessionImport(ports, () => host.emit({ type: 'sessions.refreshed' }), Date.now, (cwd) =>
      this.unknownFolder(cwd)
    )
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

  public noteFolder = async (picked: string): Promise<void> => this.ports.agent.noteShippedSettings?.(nativeRealpathOr(picked), this.listProjects().map((p) => p.path))

  public addProject(picked: string, trustedRoot?: string): Project {
    const path = nativeRealpathOr(picked)
    const existing = this.ports.projectStore.findProjectByPath(path)
    if (existing) {
      this.scanProjectSessions(existing)
      return existing
    }
    const project: Project = {
      id: asProjectId(randomUUID()),
      name: basename(path) || path,
      path,
      trustedRoot: trustedRoot ?? this.trust.knownOrAddedRoot(path),
      addedAt: Date.now(),
      workspaceId: this.ports.workspaceStore.getActiveWorkspaceId(),
      schemaVersion: SCHEMA_VERSION
    }
    this.ports.projectStore.upsertProject(project)
    this.scanProjectSessions(project)
    return project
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
    for (const s of this.ports.sessionStore.listAllSessions().filter((s) => s.projectId === projectId)) {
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
      this.host.freeWorktrees(project)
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

  public async browserSetKeepCookies(projectId: string, on: boolean | null): Promise<void> {
    const keep = on ?? this.ports.settings.getSettings().browserKeepCookies ?? true
    await this.keepCookies([this.host.projectPath(projectId)], keep, () => {
      const project = this.ports.projectStore.getProject(projectId)
      if (project) this.ports.projectStore.upsertProject({ ...project, browserKeepCookies: on ?? undefined })
    })
  }

  public async browserSetAppKeepCookies(on: boolean): Promise<void> {
    const following = this.ports.projectStore.listProjects().filter((p) => p.browserKeepCookies === undefined)
    await this.keepCookies(following.map((p) => p.path), on, () => this.ports.settings.saveSettings({ browserKeepCookies: on }))
  }

  private async keepCookies(paths: string[], on: boolean, save: () => void): Promise<void> {
    if (this.ports.browser) await this.ports.browser.setKeepCookies(paths, on, save)
    else save()
  }

  public browserSetChrome(projectId: string, on: boolean | null): void {
    const project = this.ports.projectStore.getProject(projectId)
    if (project) this.ports.projectStore.upsertProject({ ...project, browserChrome: on ?? undefined })
  }

  public browserSetPick(projectId: string, pick: ProjectBrowserPick): void {
    const project = this.ports.projectStore.getProject(projectId)
    if (project) this.ports.projectStore.upsertProject({ ...project, ...pick })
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

  private rulePath(projectId: string | null): string | null {
    return projectId ? this.host.projectPath(projectId) : null
  }

  public async readClaudeRules(projectId: string | null): Promise<ClaudeRule[]> {
    return (await this.ports.claudeRules?.read(this.rulePath(projectId))) ?? []
  }

  public addClaudeRule(projectId: string, verdict: RuleVerdict, rule: string): Promise<ClaudeRule[]> {
    this.ports.claudeRules?.add(this.host.projectPath(projectId), verdict, rule)
    return this.readClaudeRules(projectId)
  }

  public removeClaudeRule(projectId: string | null, rule: ClaudeRule): Promise<ClaudeRule[]> {
    this.ports.claudeRules?.remove(this.rulePath(projectId), rule)
    return this.readClaudeRules(projectId)
  }

  public claudeSettingsFile(): string | undefined {
    return this.ports.claudeRules?.userFile()
  }
}
