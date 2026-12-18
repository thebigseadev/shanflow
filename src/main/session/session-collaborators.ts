// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { Ports } from '../ports'
import type { SessionManager } from './session-manager'
import type { RunStatusReader } from './run-status'
import { GateRegistry } from './gates/gate-registry'
import { StatusAuthority } from './status/status-authority'
import { PlanDecisionCoordinator } from './plan/plan-decision-coordinator'
import { MessageHub } from './messaging/messaging-delivery'
import { type McpCoordinator, McpSessionOverrides } from './mcp-coordinator'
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
import { TurnEngine } from './turn/turn-engine'
import { TurnEvents } from './turn/turn-events'
import type { TurnEnds } from './turn/turn-ends'
import { buildTurnEngineState, buildTurnEngineCollaborators, type TurnEngineState } from './turn/turn-engine-wiring'
import { ProjectAdmin } from './project-admin'
import { VcsFacade } from './vcs-facade'
import { PlanUsageReader } from './plan/plan-usage-reader'
import { SessionReads } from './session-reads'
import { SessionLifecycle } from './session-lifecycle'
import { buildLineage, type Lineage } from './lineage/lineage-wiring'
import { ComposerReads } from './composer-reads'
import { AppSkillReads } from './app-skill-reads'
import { PluginCoordinator } from './plugin-coordinator'
import { importProjectSessions, transcriptRoots } from '../history/session-import'
import { recordPlanDecision } from '../transcript/plan-decision-sidecar'
import { requireSession, projectPath } from './session-lookup'
import { wireBrowser } from './browser-wiring'
import type { ScheduleCoreRef } from './schedule/schedule-core'
import { subscribeScheduleHooks } from './schedule/schedule-hooks'
import { wireTurnEndNotices } from './turn/turn-end-notices'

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
}

export interface SessionCollaboratorDeps {
  emit: (event: AgentEvent) => void
  ports: Ports
  onReviewSignal?: ((sessionId: string, phase: 'start' | 'recompute') => void) | undefined
  onTimelinePush?: ((projectId: string, body: TimelinePushBody) => void) | undefined
  sweepSessionState: (sessionId: string) => void
  scheduleCore: ScheduleCoreRef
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
  mcpOverrides: McpSessionOverrides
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
    engine: core.engine,
    worktrees: features.worktrees,
    rewindFilesCoordinator: features.rewindFilesCoordinator,
    onDetached: (parentId, childId) => bundle.lineage.onDetached(parentId, childId),
    scheduleCore: deps.scheduleCore
  })
  const reads = new SessionReads(ports, (id) => requireSession(ports, id), core.gates.asyncQuestions, core.engine.crossAgents)
  const bundle: SessionCollaborators = {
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
  return bundle
}

function buildTurnCore(deps: SessionCollaboratorDeps): TurnCore {
  const { emit, ports } = deps
  const events = new TurnEvents()
  const mcpOverrides = new McpSessionOverrides()
  const mcpApprovals = primedMcpApprovals(ports)
  const config = new TurnConfigResolver(ports, {
    disabledFor: (id) => mcpOverrides.disabledFor(id),
    approvalOf: (path) => mcpApprovals.current(path)
  })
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
    sendPrompt: (id, prompt) => engine.sendPrompt(id, prompt),
    sendOwnPrompt: (id, text, answer) => messages.sendOwnNow(id, text, answer)
  })
  const messages = buildMessageHub(deps, state, gates)
  const seams = {
    emit,
    gates,
    messaging: messages,
    events,
    status: statusAuthority,
    schedules: deps.scheduleCore,
    stopTurn: (id: string) => engine.interrupt(id)
  }
  const parts = buildTurnEngineCollaborators(state, ports, config, seams)
  const engine = new TurnEngine(ports, state, parts)
  messages.attachTurnStarter(engine)
  events.on('turnEnded', (id) => messages.onTurnEnded(id))
  events.on('parkedReplyEnded', (id) => messages.onTurnEnded(id))
  events.on('userPrompted', (id) => messages.onUserPrompt(id))
  events.on('stopHoldChanged', (id) => messages.refreshQueueHold(id))
  events.on('steerRecovered', (id, steer) => {
    messages.parkRecoveredSteer(id, steer)
    messages.flushQueue(id)
  })
  events.on('steerTakenBack', (id, clientMsgId) => messages.requeueTakenBack(id, clientMsgId))
  const { ends } = parts.idlePark
  return { config, events, ends, status, statusAuthority, engine, gates, messages, mcpOverrides, mcpApprovals }
}

function buildMessageHub(deps: SessionCollaboratorDeps, state: TurnEngineState, gates: GateRegistry): MessageHub {
  const { emit, ports } = deps
  const { status, registry } = state
  return new MessageHub(emit, ports, gates.messaging, {
    isMidTurn: (id) => status.isMidTurn(id),
    isStopped: (id) => status.isStopped(id),
    liftStop: (id) => registry.liftStop(id),
    hasOpenGate: (id) => gates.hasOpenGate(id),
    liveRun: (id) => status.liveRun(id),
    turnTargetHint: (id) => status.turnTargetHint(id),
    isSendTrusted: (from, targetId, allApplies) => gates.isTrusted(from, targetId, allApplies)
  })
}

function subscribeTurnTaps(manager: SessionManager, deps: SessionCollaboratorDeps, bundle: SessionCollaborators): void {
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

function buildFeatureCoordinators(
  manager: SessionManager,
  deps: SessionCollaboratorDeps,
  core: TurnCore
): FeatureCoordinators {
  const { emit, ports, onReviewSignal, onTimelinePush, sweepSessionState } = deps
  const { engine, mcpOverrides, mcpApprovals } = core
  const worktrees = new WorktreeCoordinator(ports, emit)
  const projectAdmin = new ProjectAdmin(ports, {
    emit,
    sweepSessionState: (id) => sweepSessionState(id),
    discardWarmNewFor: (id) => engine.discardWarmNewFor(id),
    projectPath: (id) => projectPath(ports, id),
    reconcileWorktrees: (project) => worktrees.reconcile(project)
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
    (dir) => projectAdmin.unknownTranscriptDir(dir)
  )
  const mcp = buildMcpCoordinator(ports, engine, mcpOverrides, mcpApprovals)
  const timeline = new TimelineCoordinator(ports, onTimelinePush, (sessionId, pointId, checkpointUuid, gloss) =>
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
    modelOf: (session) => core.config.effectiveOptions(session).model,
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
    sendPrompt: (id, prompt) => engine.sendPrompt(id, prompt)
  })
}
