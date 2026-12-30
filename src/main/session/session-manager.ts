// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEngine, AgentEvent, BoardImageFile, MoveToWorktreeResult, OptionOverrides, PermissionMode, QuitFacts, RewindFilesPreview, RewindResult,
  Session, SessionOptions, SessionSetup, SessionStatus, SessionWorktree, IsolationSetup, WorktreeForkPick
} from '@shared/protocol'
import { GateRegistry } from './gates/gate-registry'
import { PlanDecisionCoordinator } from './plan/plan-decision-coordinator'
import { MessageHub } from './messaging/messaging-delivery'
import { McpCoordinator } from './mcp-coordinator'
import { TurnConfigResolver } from './turn/turn-config'
import { applySessionMode, saveWithLiveModes } from './session-mode'
import { AsideCoordinator } from './aside-coordinator'
import { TimelineCoordinator, type TimelinePushBody } from './timeline-coordinator'
import { RewindFilesCoordinator } from './rewind-files-coordinator'
import { WorktreeCoordinator } from './worktree-coordinator'
import { WorktreeMove } from './worktree-move'
import { WorktreeFork } from './worktree-fork'
import type { RemoteSyncCoordinator } from './remote-sync/remote-sync-coordinator'
import { sessionEngine } from '@shared/codex'
import { remoteOpenFacts, RemoteSyncRouter } from './remote-sync/remote-sync-router'
import { ForeignTurnAttach } from './turn/foreign-turn'
import type { WarmParkManager } from './warm/warm-park'
import { externalEngine, externalEngines, type HelperRun, type Ports } from '../ports'
import type { SessionWatcher } from './session-watcher'
import type { TurnEngine } from './turn/turn-engine'
import type { ProjectAdmin } from './project-admin'
import type { VcsFacade } from './vcs-facade'
import type { PlanUsageReader } from './plan/plan-usage-reader'
import type { SessionReads } from './session-reads'
import type { SessionLifecycle } from './session-lifecycle'
import { SessionRemoval } from './session-removal'
import type { Lineage } from './lineage/lineage-wiring'
import type { ComposerReads } from './composer-reads'
import type { AppSkillReads } from './app-skill-reads'
import type { PluginCoordinator } from './plugin-coordinator'
import { HooksCoordinator } from './hooks-coordinator'
import type { StatusAuthority } from './status/status-authority'
import { buildSessionCollaborators } from './session-collaborators'
import type { LimitContinue } from './plan/limit-continue'
import { followClaudeLogin } from './claude-login'
import { SessionSweepRegistry } from './session-sweep'
import { SessionScheduleLauncher } from './schedule/schedule-launcher'
import { ScheduleCoreRef, type ScheduleSessionCore } from './schedule/schedule-core'
import type { BoardReviewEnded } from '@shared/board/board-rules'
import { LiveTaskLedger } from '../windows/live-task-ledger'
import { ProjectToolCores, type BoardCore, type SessionMapCore } from './project-tool-cores'
import { answerBoardReview } from './board/board-review-answer'
import type { ScheduleLauncher } from '../ports'

export { PREWARM_DEBOUNCE_MS, WARM_FLOOR } from './turn/turn-engine'

export class SessionManager {
  public readonly engine: TurnEngine
  private readonly statusAuthority: StatusAuthority
  public readonly planUsageReader: PlanUsageReader
  public readonly reads: SessionReads
  public readonly gates: GateRegistry
  public readonly plans: PlanDecisionCoordinator
  public readonly messages: MessageHub
  private watcher: SessionWatcher
  public readonly mcp: McpCoordinator
  private config: TurnConfigResolver
  public readonly asides: AsideCoordinator
  public readonly timeline: TimelineCoordinator
  private readonly rewindFilesCoordinator: RewindFilesCoordinator
  public readonly worktrees: WorktreeCoordinator
  public readonly remoteSync: RemoteSyncCoordinator
  public readonly remote: RemoteSyncRouter
  private readonly dropForeignTurns: () => void
  private readonly dropAgyForeign: () => void
  public readonly vcs: VcsFacade
  public readonly projectAdmin: ProjectAdmin
  private readonly lifecycle: SessionLifecycle
  private readonly removal: SessionRemoval
  private readonly lineage: Lineage
  public readonly composerReads: ComposerReads
  public readonly appSkills: AppSkillReads
  public readonly plugins: PluginCoordinator
  public readonly hooks: HooksCoordinator
  private readonly limitContinue: LimitContinue
  private readonly sweeps = new SessionSweepRegistry()
  private readonly scheduleCore = new ScheduleCoreRef()
  private readonly toolCores = new ProjectToolCores()
  private readonly liveTasks = new LiveTaskLedger()

  private readonly emit = (event: AgentEvent): void => {
    this.liveTasks.observe(event)
    this.send(event)
  }

  public constructor(
    private readonly send: (event: AgentEvent) => void,
    private ports: Ports,
    private onReviewSignal?: (sessionId: string, phase: 'start' | 'recompute') => void,
    onTimelinePush?: (projectId: string, body: TimelinePushBody) => void,
    private onSessionClosed?: (sessionId: string, archived?: boolean) => void
  ) {
    const { emit } = this
    const c = buildSessionCollaborators(this, {
      emit,
      ports,
      onReviewSignal,
      onTimelinePush,
      sweepSessionState: (id) => this.sweepSessionState(id),
      onArchived: (id) => this.onSessionClosed?.(id, true),
      scheduleCore: this.scheduleCore,
      toolCores: this.toolCores
    })
    this.engine = c.engine
    this.statusAuthority = c.statusAuthority
    this.planUsageReader = c.planUsageReader
    this.reads = c.reads
    this.gates = c.gates
    this.plans = c.plans
    this.messages = c.messages
    this.watcher = c.watcher
    this.mcp = c.mcp
    this.config = c.config
    this.asides = c.asides
    this.timeline = c.timeline
    this.rewindFilesCoordinator = c.rewindFilesCoordinator
    this.worktrees = c.worktrees
    this.remoteSync = c.remoteSync
    this.remote = new RemoteSyncRouter(c.remoteSync, ports, (id) => remoteOpenFacts(ports.sessionStore, c.config, id))
    const foreign = new ForeignTurnAttach(ports.sessionStore, c.engine)
    this.dropForeignTurns = ports.codexEngine?.onForeignTurn((turn) => foreign.attach(turn)) ?? (() => undefined)
    this.dropAgyForeign = ports.antigravityEngine?.sessionRemote?.onForeignTurn(({ sessionId, turnId }) => c.engine.attachTurn(sessionId, turnId)) ?? (() => undefined)
    this.vcs = c.vcs
    this.projectAdmin = c.projectAdmin
    this.lifecycle = c.lifecycle
    this.removal = new SessionRemoval(ports, { ...c, emit })
    this.lineage = c.lineage
    this.composerReads = c.composerReads
    this.appSkills = c.appSkills
    this.plugins = c.plugins
    this.hooks = new HooksCoordinator(ports)
    this.limitContinue = c.limitContinue
    followClaudeLogin(ports, { ...c, scheduleCore: this.scheduleCore })
    this.registerSweeps()
    for (const project of ports.projectStore.listProjects()) {
      void this.worktrees.reconcile(project).catch(() => {})
      void this.mcp.migrateOverrides(project.id).catch(() => {})
    }
  }

  public start(): void {
    this.watcher.start()
    this.projectAdmin.watchExternal()
  }

  public quitFacts(): QuitFacts {
    const turns = this.engine.midTurnIds()
    const tasks = this.liveTasks.backgroundTasks().filter((t) => !turns.includes(t.sessionId) && this.ports.sessionStore.getSession(t.sessionId))
    return {
      running: turns.length + tasks.length,
      large: this.engine.large.count()
    }
  }

  public attachScheduler(modelSupported?: (model: string) => boolean): ScheduleLauncher {
    return new SessionScheduleLauncher({
      ports: this.ports,
      lifecycle: this.lifecycle,
      engine: this.engine,
      config: this.config,
      worktrees: this.worktrees,
      unattended: this.gates.unattended,
      queued: () => this.messages.queuedSessionIds(),
      note: (id, note) => this.gates.note(id, note),
      history: (id) => this.reads.getHistory(id),
      emit: this.emit,
      modelSupported
    })
  }

  public connectScheduler(core: ScheduleSessionCore): void {
    this.scheduleCore.current = core
  }

  public connectBoard(core: BoardCore): void { this.toolCores.board.current = core }
  public connectSessionMap(core: SessionMapCore): void { this.toolCores.sessionMap.current = core }

  public boardReviewEnded(_projectId: string, ended: BoardReviewEnded, images: BoardImageFile[] = []): string | undefined {
    return answerBoardReview({ messages: this.messages, ports: this.ports }, ended, images)
  }

  public dispose(): void {
    this.remoteSync.disposeAll()
    this.dropForeignTurns()
    this.dropAgyForeign()
    this.asides.dispose()
    this.limitContinue.dispose()
    this.engine.dispose()
    this.watcher.stop()
    this.projectAdmin.unwatchExternal()
  }

  public listRunning(): string[] {
    const all = this.ports.presence.runningAgentSessionIds()
    if (all.length === 0) return all
    const managed = new Set<string>([...this.engine.runningIds(), ...this.engine.parkedSessionIds()])
    if (managed.size === 0) return all
    const mineAgentIds = new Set<string>()
    for (const sid of managed) {
      const agentSessionId = this.ports.sessionStore.getSession(sid)?.agentSessionId
      if (agentSessionId) mineAgentIds.add(agentSessionId)
    }
    return mineAgentIds.size === 0 ? all : all.filter((id) => !mineAgentIds.has(id))
  }

  public listSessions(open?: string): Session[] { return this.lifecycle.listSessions(open) }
  public liveStatus(sessionId: string): SessionStatus | undefined { return this.statusAuthority.current(sessionId) }
  public createSession(projectId: string, title?: string, isolation?: IsolationSetup, setup?: SessionSetup): Promise<Session> { return this.lifecycle.createSession(projectId, title, isolation, setup) }
  public resumeSession(sessionId: string): Session { return this.lifecycle.resumeSession(sessionId) }
  public forkSession(sessionId: string, promptCheckpointUuid?: string, engine?: AgentEngine, into?: SessionWorktree): Promise<Session> { return this.lifecycle.forkSession(sessionId, promptCheckpointUuid, engine, into) }
  public rewindSession(sessionId: string, promptCheckpointUuid: string, restoreFiles?: boolean): Promise<RewindResult> { return this.lifecycle.rewindSession(sessionId, promptCheckpointUuid, restoreFiles) }
  public previewRewindFiles(sessionId: string, promptCheckpointUuid: string): Promise<RewindFilesPreview> { return this.lifecycle.previewRewindFiles(sessionId, promptCheckpointUuid) }
  public renameSession(sessionId: string, title: string): void { this.lifecycle.renameSession(sessionId, title) }
  public archiveSession(sessionId: string): Promise<void> { return this.lifecycle.archiveSession(sessionId) }
  public unarchiveSession(sessionId: string): Promise<void> { return this.lifecycle.unarchiveSession(sessionId) }
  public listArchivedSessions(): Session[] { return this.lifecycle.listArchivedSessions() }
  public deleteSessions(sessionIds: string[], withWorktrees = false): Promise<void> { return this.removal.delete(sessionIds, withWorktrees) }
  public deletableWorktrees(sessionIds: string[]): string[] { return this.removal.deletableWorktrees(sessionIds) }
  public removeWorktree(projectId: string, path: string): Promise<void> { return this.removal.removeWorktree(projectId, path) }
  public moveToWorktree(sessionId: string, name: string, copy?: boolean): Promise<MoveToWorktreeResult> { return new WorktreeMove(this.ports, this).move(sessionId, name, copy) }
  public forkToWorktree(sessionId: string, name: string, pick?: WorktreeForkPick): Promise<MoveToWorktreeResult> { return new WorktreeFork(this.ports, this).fork(sessionId, name, pick) }
  public moveSession(sessionId: string, targetProjectId: string): void { this.lifecycle.moveSession(sessionId, targetProjectId) }
  public detachSession(childId: string): void { this.lifecycle.detachSession(childId) }
  public permissionModeOf(session: Session): PermissionMode { return this.config.effectiveOptions(session).permissionMode }
  public optionsOf(session: Session): SessionOptions { return this.config.effectiveOptions(session) }
  public helperRun(): HelperRun | null { return this.config.helperRun() }
  public claudeAccountChanged(): void {
    this.planUsageReader.forget()
    this.claudeSignedIn()
  }
  public claudeSignedIn(): void {
    if (!this.ports.providers?.hasKey('claude')) this.scheduleCore.current?.loginChanged('claude')
  }
  public setSessionMode(id: string, mode: PermissionMode): { appliesNextTurn: boolean } {
    const run = this.engine.liveRun(id)
    applySessionMode(this.ports, (s) => this.engine.liveRun(s), id, mode)
    return { appliesNextTurn: !!run && !run.applyLiveMode }
  }
  public savingModes<T>(save: () => T): T { return saveWithLiveModes({ runs: this.engine, sessions: this.ports.sessionStore, modeOf: (s) => this.permissionModeOf(s) }, save) }
  public hasActiveTurn(sessionId: string): boolean { return this.engine.isRunning(sessionId) }

  public warmSession(sessionId: string): void {
    const session = this.ports.sessionStore.getSession(sessionId)
    const engine = session && sessionEngine(session)
    if (!engine || engine === 'claude' || this.engine.isRunning(sessionId)) return
    const facts = remoteOpenFacts(this.ports.sessionStore, this.config, sessionId)
    if (facts) externalEngine(this.ports, engine)?.preWarm?.(facts)
  }

  public hasActiveTurnInProject(projectId: string): boolean {
    for (const id of this.engine.runningIds())
      if (this.ports.sessionStore.getSession(id)?.projectId === projectId) return true
    return false
  }

  private sweepSessionState(sessionId: string): void {
    this.sweeps.sweep(sessionId)
  }

  private registerSweeps(): void {
    this.sweeps.register('engine', 'engine.detachRun', (id) => this.engine.detachRun(id))
    this.sweeps.register('content', 'messages.dropSession', (id) => this.messages.dropSession(id))
    this.sweeps.register('content', 'lineage.dropSession', (id) => this.lineage.dropSession(id))
    this.sweeps.register('content', 'workflows.dropSession', (id) => this.engine.workflows.dropSession(id))
    this.sweeps.register('content', 'crossAgents.dropSession', (id) => this.engine.crossAgents.dropSession(id))
    this.sweeps.register('content', 'gates.clearTrust', (id) => this.gates.clearTrust(id))
    this.sweeps.register('content', 'gates.unattended.clear', (id) => this.gates.unattended.clear(id))
    this.sweeps.register('content', 'gates.cardGrants.revoke', (id) => this.gates.cardGrants.revoke(id))
    this.sweeps.register('content', 'gates.asyncQuestions.drop', (id) => this.gates.asyncQuestions.drop(id))
    this.sweeps.register('content', 'gates.extensionAsks.forget', (id) => this.gates.extensionAsks.forget(id))
    this.sweeps.register('content', 'statusAuthority.release', (id) => this.statusAuthority.release(id))
    this.sweeps.register('content', 'asides.dropSession', (id) => this.asides.dropSession(id))
    this.sweeps.register('content', 'limitContinue.forget', (id) => this.limitContinue.forget(id))
    this.sweeps.register('content', 'remoteSync.dropSession', (id) => this.remote.dropSession(id))
    this.sweeps.register('content', 'engine.dropSession', (id) => this.engine.dropSession(id))
    this.sweeps.register('content', 'externalEngines.dropSession', (id) => {
      for (const engine of externalEngines(this.ports)) engine.dropSession(id)
    })
    this.sweeps.register('content', 'staging.sweep', (id) => this.ports.staging.sweep(id))
    this.sweeps.register('content', 'drafts.forget', (id) => this.ports.drafts?.forget(id))
    this.sweeps.register('content', 'providers.releaseSession', (id) => this.ports.providers?.releaseSession(id))
    this.sweeps.register('content', 'browser.closeSession', (id) => this.ports.browser?.closeSession(id))
    this.sweeps.register('host', 'onSessionClosed', (id) => this.onSessionClosed?.(id))
  }

  private effectiveOptions(session: Session, perCall: OptionOverrides = {}): SessionOptions {
    return this.config.effectiveOptions(session, perCall)
  }

  public get warmPark(): WarmParkManager { return this.engine.warmPark }
}
