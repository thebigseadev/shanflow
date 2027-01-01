// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { Ports } from '../ports'
import type { SessionManager } from './session-manager'
import type { RunStatusReader } from './run-status'
import { GateRegistry } from './gates/gate-registry'
import { StatusAuthority } from './status/status-authority'
import { PlanDecisionCoordinator } from './plan/plan-decision-coordinator'
import { MessageHub } from './messaging/messaging-delivery'
import { wireSteers } from './messaging/steer-wiring'
import type { McpCoordinator } from './mcp-coordinator'
import type { McpApprovalCache } from './mcp-approval-cache'
import { buildMcpCoordinator, primedMcpApprovals } from './mcp-collaborators'
import { TurnConfigResolver } from './turn/turn-config'
import type { AsideCoordinator } from './aside-coordinator'
import { buildAsides } from './aside-wiring'
import { TimelineCoordinator, type TimelinePushBody } from './timeline-coordinator'
import { RewindFilesCoordinator } from './rewind-files-coordinator'
import { WorktreeCoordinator } from './worktree-coordinator'
import { buildRemoteSync, type RemoteSyncCoordinator } from './remote-sync/remote-sync-host'
import { republishFacts, subscribeRemoteSync } from './remote-sync/remote-sync-taps'
import { SessionWatcher, projectsInTranscriptDir } from './session-watcher'
import { acceptEditsSeam } from './session-mode'
import { TurnEngine } from './turn/turn-engine'
import { TurnEvents } from './turn/turn-events'
import type { TurnEnds } from './turn/turn-ends'
import { buildTurnEngineState, buildTurnEngineCollaborators, type TurnEngineState } from './turn/turn-engine-wiring'
import { ProjectAdmin } from './project-admin'
import { VcsFacade } from './vcs-facade'
import { PlanUsageReader } from './plan/plan-usage-reader'
import { SessionReads } from './session-reads'
import { SessionLifecycle, type SessionLifecycleHost } from './session-lifecycle'
import { buildLineage, type Lineage } from './lineage/lineage-wiring'
import { ComposerReads } from './composer-reads'
import { AppSkillReads } from './app-skill-reads'
import { PluginCoordinator } from './plugin-coordinator'
import { importProjectSessions, transcriptRoots } from '../history/session-import'
import { recordPlanDecision } from '../transcript/plan-decision-sidecar'
import { requireSession, projectPath } from './session-lookup'
import { wireBrowser } from './browser-wiring'
import type { ScheduleCoreRef } from './schedule/schedule-core'
import type { ProjectToolCores } from './project-tool-cores'
import { subscribeScheduleHooks } from './schedule/schedule-hooks'
import { wireTurnEndNotices } from './turn/turn-end-notices'
import { wireLimitContinue } from './plan/limit-continue-wiring'
import type { LimitContinue } from './plan/limit-continue'

export interface SessionCollaborators extends FeatureCoordinators {
  config: TurnConfigResolver
  events: TurnEvents
  status: RunStatusReader
  statusAuthority: StatusAuthority
  engine: TurnEngine
  planUsageReader: PlanUsageReader
  reads: SessionReads
  gates: GateRegistry
  messages: MessageHub
  lifecycle: SessionLifecycle
  lineage: Lineage
  composerReads: ComposerReads
  appSkills: AppSkillReads
  plugins: PluginCoordinator
  limitContinue: LimitContinue
}

type TappedCollaborators = Omit<SessionCollaborators, 'limitContinue'>

export interface SessionCollaboratorDeps extends Pick<SessionLifecycleHost, 'sweepSessionState' | 'onArchived'> {
  emit: (event: AgentEvent) => void
  ports: Ports
  onReviewSignal?: ((sessionId: string, phase: 'start' | 'recompute') => void) | undefined
  onTimelinePush?: ((projectId: string, body: TimelinePushBody) => void) | undefined
  scheduleCore: ScheduleCoreRef
  toolCores: ProjectToolCores
}

interface TurnCore {
  config: TurnConfigResolver
  events: TurnEvents
  ends: TurnEnds
  status: RunStatusReader
  statusAuthority: StatusAuthority
  engine: TurnEngine
  gates: GateRegistry
  messages: MessageHub
  mcpApprovals: McpApprovalCache
}

export interface FeatureCoordinators {
  watcher: SessionWatcher
  mcp: McpCoordinator
  timeline: TimelineCoordinator
  rewindFilesCoordinator: RewindFilesCoordinator
  asides: AsideCoordinator
  worktrees: WorktreeCoordinator
  remoteSync: RemoteSyncCoordinator
  plans: PlanDecisionCoordinator
  vcs: VcsFacade
  projectAdmin: ProjectAdmin
}

export function buildSessionCollaborators(
  manager: SessionManager,
  deps: SessionCollaboratorDeps
): SessionCollaborators {
  const { emit, ports, sweepSessionState } = deps
  const core = buildTurnCore(deps)
  const features = buildFeatureCoordinators(manager, deps, core)
  const lifecycle = new SessionLifecycle(ports, {
    emit,
    sweepSessionState,
    onArchived: deps.onArchived,
    engine: core.engine,
    worktrees: features.worktrees,
    rewindFilesCoordinator: features.rewindFilesCoordinator,
    onDetached: (parentId, childId) => bundle.lineage.onDetached(parentId, childId),
    scheduleCore: deps.scheduleCore
  })
  const { crossAgents, workflows } = core.engine
  const live = { crossAgents, workflows, runs: core.status }
  const reads = new SessionReads(ports, (id) => requireSession(ports, id), core.gates.asyncQuestions, live)
  const bundle: TappedCollaborators = {
    config: core.config,
    events: core.events,
    status: core.status,
    statusAuthority: core.statusAuthority,
    engine: core.engine,
    gates: core.gates,
    messages: core.messages,
    ...features,
    planUsageReader: new PlanUsageReader(() => core.engine.allRuns(), ports.planUsageCache),
    reads,
    lifecycle,
    lineage: buildLineage({ ...core, ...features, emit, ports, lifecycle, reads }),
    composerReads: new ComposerReads(ports, core.engine),
    appSkills: new AppSkillReads(ports),
    plugins: new PluginCoordinator(ports)
  }
  subscribeTurnTaps(manager, deps, bundle)
  return { ...bundle, limitContinue: wireLimitContinue(bundle.events, { ...bundle, ports, emit }) }
}

function buildTurnCore(deps: SessionCollaboratorDeps): TurnCore {
  const { emit, ports } = deps
  const events = new TurnEvents()
  const mcpApprovals = primedMcpApprovals(ports)
  const config = new TurnConfigResolver(ports, { approvalOf: (path) => mcpApprovals.current(path), boardOn: deps.toolCores.boardOn, sessionMapFor: deps.toolCores.sessionMapFor })
  const state = buildTurnEngineState(ports, config, events)
  const { status } = state
  const factEmit = republishFacts(events, emit)
  const statusAuthority = new StatusAuthority(factEmit, ports.sessionStore)
  const gates = new GateRegistry(factEmit, statusAuthority, ports.sessionStore, ports.policyStore, {
    onGateSettled: (id, requestId) => events.publish('gateSettled', id, requestId),
    urlOpener: ports.urlOpener,
    nestRecords: ports.nestRecords,
    answeredQuestions: ports.answeredQuestions,
    usage: ports.usage,
    deadlineMs: Number(process.env.SHANFLOW_UNATTENDED_DEADLINE_MS) || undefined,
    sendPrompt: (id, prompt) => engine.sendPrompt(id, prompt, {}, { keepHeldCards: true }),
    sendOwnPrompt: (id, text, answer) => messages.sendOwnNow(id, text, answer),
    ...acceptEditsSeam({ ports, emit, liveRun: (id) => engine.liveRun(id), modeOf: (s) => config.effectiveOptions(s).permissionMode })
  })
  const messages = buildMessageHub(deps, state, gates, config)
  const seams = {
    emit,
    gates,
    messaging: messages,
    events,
    status: statusAuthority,
    schedules: deps.scheduleCore,
    board: deps.toolCores.board,
    sessionMap: deps.toolCores.sessionMap,
    stopTurn: (id: string) => engine.interrupt(id)
  }
  const parts = buildTurnEngineCollaborators(state, ports, config, seams)
  const engine = new TurnEngine(ports, state, parts)
  messages.attachTurnStarter(engine)
  events.on('turnEnded', (id) => messages.onTurnEnded(id))
  events.on('parkedReplyEnded', (id) => messages.onTurnEnded(id))
  events.on('userPrompted', (id) => messages.onUserPrompt(id))
  events.on('stopHoldChanged', (id) => messages.refreshQueueHold(id))
  events.on('agentEvent', (e) => messages.guidelines.onEvent(e))
  wireSteers(events, messages)
  return { config, events, ends: parts.idlePark.ends, status, statusAuthority, engine, gates, messages, mcpApprovals }
}

function buildMessageHub(
  deps: SessionCollaboratorDeps,
  state: TurnEngineState,
  gates: GateRegistry,
  config: TurnConfigResolver
): MessageHub {
  const { emit, ports } = deps
  const { status, registry } = state
  return new MessageHub(emit, ports, gates.messaging, {
    isMidTurn: (id) => status.isMidTurn(id),
    isStopped: (id) => status.isStopped(id) || (!status.isRunning(id) && registry.holdsQueue(id)),
    queueHold: registry,
    hasOpenGate: (id) => gates.hasOpenGate(id),
    liveRun: (id) => status.liveRun(id),
    turnTargetHint: (id) => status.turnTargetHint(id),
    sessionMap: (projectId) => deps.toolCores.sessionMap.current?.get(projectId),
    isSendTrusted: (from, targetId, allApplies) => gates.isTrusted(from, targetId, allApplies),
    isBypass: (id) => {
      const session = ports.sessionStore.getSession(id)
      return !!session && config.effectiveOptions(session).permissionMode === 'bypass'
    }
  })
}

function subscribeTurnTaps(manager: SessionManager, deps: SessionCollaboratorDeps, bundle: TappedCollaborators): void {
  const events = bundle.events
  events.on('changePoint', (id, point) => bundle.timeline.onTurnChangePoint(id, point))
  if (deps.onReviewSignal) events.on('reviewSignal', deps.onReviewSignal)
  events.on('warmthChanged', () => bundle.watcher.emitPresence())
  events.on('exitPlanResolved', (id, toolUseId, plan) => bundle.plans.onExitPlanModeResolved(id, toolUseId, plan))
  events.on('turnEnded', (id) => bundle.projectAdmin.turnSettled(id))
  events.on('agentEvent', (e) => {
    if (e.type === 'turn.started') bundle.asides.onTurnStarted(e.sessionId)
    if (e.type === 'plan.usage') bundle.planUsageReader.remember(e.usage)
  })
  events.on('turnEnded', (id) => bundle.asides.onTurnSettled(id))
  subscribeRemoteSync(events, bundle.remoteSync)
  wireBrowser({ events, ports: deps.ports, emit: deps.emit })
  events.on('turnEnded', (id) => bundle.gates.cardGrants.endTurn(id))
  events.on('stopRequested', (id) => bundle.gates.cardGrants.revoke(id))
  subscribeScheduleHooks(events, { ...deps, ...bundle })
  wireTurnEndNotices(events, deps.ports, { ...bundle, emit: deps.emit })
}

function buildFeatureCoordinators(manager: SessionManager, deps: SessionCollaboratorDeps, core: TurnCore): FeatureCoordinators {
  const { emit, ports, onReviewSignal, onTimelinePush, sweepSessionState } = deps
  const { engine, mcpApprovals } = core
  const worktrees = new WorktreeCoordinator(ports, emit)
  const projectAdmin = new ProjectAdmin(ports, {
    emit,
    sweepSessionState: (id) => sweepSessionState(id),
    discardWarmNewFor: (id) => engine.discardWarmNewFor(id),
    projectPath: (id) => projectPath(ports, id),
    reconcileWorktrees: (project) => worktrees.reconcile(project),
    freeWorktrees: (project) =>
      void worktrees.locks.sync(project.id, project.path, ports.worktreeMetaStore.listWorktreeMeta(project.id).map((m) => m.path))
  })
  const watcher = new SessionWatcher(
    emit,
    ports.presence,
    ports.sessionStore,
    () => projectAdmin.importAllSessions(),
    (id) => engine.isRunning(id),
    () => engine.atRiskRoster(),
    () => manager.listRunning(),
    (projectId) => {
      const project = ports.projectStore.getProject(projectId)
      return project ? importProjectSessions(ports, project) : false
    },
    () => engine.warmSessionIds(),
    (dir) => projectsInTranscriptDir(transcriptRoots(ports), dir),
    (dir) => projectAdmin.unknownFolder(dir)
  )
  const mcp = buildMcpCoordinator(ports, engine, mcpApprovals)
  const timeline = new TimelineCoordinator(ports, core.config, onTimelinePush, (sessionId, pointId, checkpointUuid, gloss) =>
    emit({ type: 'changePoint.gloss', sessionId, pointId, checkpointUuid, gloss })
  )
  const rewindFilesCoordinator = new RewindFilesCoordinator(
    ports,
    async (id) => engine.liveRun(id) ?? engine.parkedRun(id) ?? (await engine.reviveAndPark(id)) ?? undefined
  )
  const asides = buildAsides({ emit, ports, engine, config: core.config })
  const plans = buildPlanCoordinator(deps, core)
  const remoteSync = buildRemoteSync({ emit, ports, config: core.config, gates: core.gates, plans, engine })
  const vcs = new VcsFacade(ports, {
    requireSession: (id) => requireSession(ports, id),
    hasActiveTurn: (id) => engine.isRunning(id),
    config: core.config,
    onReviewSignal
  })
  return { watcher, mcp, timeline, rewindFilesCoordinator, asides, worktrees, remoteSync, plans, vcs, projectAdmin }
}

function buildPlanCoordinator(deps: SessionCollaboratorDeps, core: TurnCore): PlanDecisionCoordinator {
  const { emit, ports } = deps
  const { engine, gates, config } = core
  return new PlanDecisionCoordinator({
    resolvePlanGate: (requestId, allow) => gates.answerPlan(requestId, allow),
    wasPlanGated: (id, toolUseId) => gates.consumePlanGate(id, toolUseId),
    applyLiveMode: (id, mode) => {
      if (ports.sessionStore.getSession(id)?.readOnly) return
      void engine.liveRun(id)?.applyLiveMode?.(mode)
    },
    persistMode: (id, mode) => void ports.settings.saveSessionOptions(id, { permissionMode: mode }),
    currentMode: (id) => {
      const s = ports.sessionStore.getSession(id)
      return s ? config.effectiveOptions(s).permissionMode : 'default'
    },
    agentSessionId: (id) => ports.sessionStore.getSession(id)?.agentSessionId,
    recordDecision: recordPlanDecision,
    emit,
    sendPrompt: (id, prompt) => engine.sendPrompt(id, prompt, {}, { keepHeldCards: true })
  })
}
