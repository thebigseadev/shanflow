// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { externalEngines, type CommandsEnded, type Ports } from '../../ports'
import type { TurnConfigResolver } from './turn-config'
import type { TurnSeams } from './turn-seams'
import type { TurnEvents } from './turn-events'
import type { IllegalTransition } from './turn-lifecycle'
import { CompactionWindowResolver } from '../compact/compaction-window'
import { RunRegistry } from '../run-registry'
import { RunStatus } from '../run-status'
import { LargeSessions } from '../warm/large-sessions'
import { WarmParkManager } from '../warm/warm-park'
import { WarmPoolSpawner } from '../warm/warm-pool-spawner'
import { NewThreadWarm } from '../warm/new-thread-warm'
import { IdleParkController } from '../warm/idle-park'
import { TurnRunner } from './turn-runner'
import { TurnDispatcher } from './turn-dispatch'
import { StopFlow } from './stop-flow'
import { StopUnsend } from './stop-unsend'
import { AutoTitleController } from './turn-title'
import { RunCallbackFactory } from './run-callbacks'
import { PromptMirror } from '../remote-sync/prompt-mirror'
import { wireGateHandOff } from './gate-handoff'
import { EnteredWorktrees } from '../entered-worktree'
import { folderGone, requireSession } from '../session-lookup'
import { EngineWorkflows } from '../workflows/engine-workflows'
import { CallCards, WORKFLOW_CARDS } from '../cross-agent/call-cards'
import { CrossAgents, type CrossAgentHost } from '../cross-agent/cross-agents'
import { writerCard } from '../cross-agent/writer-card'
import { AppWork } from '../cross-agent/app-work'
import { CommandWakes, wakeWithResult } from '../cross-agent/result-wake'
import { EngineGate } from '../lineage/engine-gate'
import { logger } from '../../platform/logger'

const elog = logger('turn-engine')

function reportIllegalTransition(t: IllegalTransition): void {
  const msg = `[${t.sessionId.slice(0, 8)}] illegal turn-lifecycle transition: ${t.from} --${t.event}-->`
  elog.error(msg)
  if (process.env.TURN_LIFECYCLE_STRICT === '1') throw new Error(msg)
}

export interface TurnEngineState {
  compaction: CompactionWindowResolver
  registry: RunRegistry
  warmPark: WarmParkManager
  status: RunStatus
  appWork: AppWork
}

export interface TurnEngineParts {
  spawner: WarmPoolSpawner
  idlePark: IdleParkController
  runner: TurnRunner
  dispatch: TurnDispatcher
  stops: StopFlow
  mirror: PromptMirror
  crossAgents: CrossAgents
  workflows: EngineWorkflows
  newThreads: NewThreadWarm
  large: LargeSessions
}

export function buildTurnEngineState(ports: Ports, config: TurnConfigResolver, events: TurnEvents): TurnEngineState {
  const compaction = new CompactionWindowResolver(ports, config)
  const registry = new RunRegistry(reportIllegalTransition, (id) => events.publish('stopHoldChanged', id))
  const warmPark = new WarmParkManager(ports, config, {
    isRunning: (id) => registry.isRunning(id),
    clearTurnCtx: (id) => registry.deleteCtx(id),
    notifyWarmth: () => events.publish('warmthChanged'),
    folderGone: (id) => folderGone(ports, requireSession(ports, id)),
    planRead: (usage) => events.publish('agentEvent', { type: 'plan.usage', usage })
  })
  const appWork = new AppWork((id) => {
    if (!status.isMidTurn(id)) events.publish('backgroundAgentsEnded', id)
  })
  const engineAgents = (id?: string): number => externalEngines(ports).reduce((sum, e) => sum + (e.backgroundAgents?.(id) ?? 0), 0)
  const status = new RunStatus(registry, warmPark, engineAgents, (id) => appWork.count(id))
  return { compaction, registry, warmPark, status, appWork }
}

export function buildTurnEngineCollaborators(
  state: TurnEngineState,
  ports: Ports,
  config: TurnConfigResolver,
  seams: TurnSeams
): TurnEngineParts {
  const { compaction, registry, warmPark } = state
  const idlePark = new IdleParkController(registry, warmPark, seams)
  const titles = new AutoTitleController(ports, warmPark, seams)
  const unsend = new StopUnsend(ports, warmPark, (id) => titles.forgetSession(id), seams.emit)
  const engines = new EngineGate(ports)
  const host: CrossAgentHost = {
    permissionMode: (session) => config.effectiveOptions(session, registry.ctx(session.id)?.perCall).permissionMode,
    askWriter: writerCard(seams.gates, (id) => ports.sessionStore.getSession(id)?.projectPath ?? ''),
    emit: seams.emit,
    wake: (id, prompt, wake) =>
      wakeWithResult({ runs: registry, pushSteer: (s, p) => dispatch.pushSteer(s, p), runTurn: (req) => runner.runTurn(req) }, id, prompt, wake),
    track: (id, work) => state.appWork.track(id, work)
  }
  const crossAgents = new CrossAgents(ports, engines, host)
  const workflows = new EngineWorkflows(ports, engines, host, new CallCards(WORKFLOW_CARDS))
  const commandWakes = new CommandWakes({ runs: registry, runTurn: (req) => runner.runTurn(req) })
  const commandsEnded = (id: string, ...[ends]: Parameters<CommandsEnded>): void => {
    const waking = commandWakes.add(id, ends)
    if (waking) state.appWork.track(id, waking)
  }
  const callbacks = new RunCallbackFactory(ports, config, seams, { registry, warmPark, compaction, idlePark, unsend, crossAgents, workflows, wake: host.wake, commandsEnded })
  for (const server of callbacks.appTools) ports.appTools?.serve(server)
  const spawner = new WarmPoolSpawner(
    ports,
    config,
    { warmPark, compaction, callbacks },
    {
      isRunning: (id) => registry.isRunning(id),
      runCount: () => registry.runCount(),
      installDoneChain: (id, run) => runner.installDoneChain(id, run)
    }
  )
  const runnerParts = { registry, status: state.status, warmPark, spawner, compaction, idlePark, titles, callbacks }
  const runner = new TurnRunner(ports, config, runnerParts, seams)
  warmPark.attachTurnStarter({
    runTurn: (id, prompt, perCall) => {
      runner.runTurn({ sessionId: id, prompt, perCall, idleCompaction: true })
      seams.emit({ type: 'compaction.run', sessionId: id })
    }
  })
  const mirror = new PromptMirror(ports)
  const dispatch = new TurnDispatcher(ports, config, { registry, spawner, compaction, runner, mirror, status: state.status }, seams)
  const stops = new StopFlow(
    { registry, warmPark, spawner, compaction, idlePark, unsend, titles, sessions: ports.sessionStore, usage: ports.usage },
    seams
  )
  seams.events.on('gateSettled', (id) => idlePark.onGateSettled(id))
  seams.events.on('gateCancelled', (id) => idlePark.onGateSettled(id))
  wireGateHandOff(seams.events, warmPark, seams.gates)
  const entered = new EnteredWorktrees({ ...ports, emit: seams.emit })
  seams.events.on('worktreeMoved', (id, to) => entered.move(id, to))
  seams.events.on('userPrompted', (id) => {
    warmPark.keepAfterCompact(id)
    void entered.leaveIfGone(id)
  })
  seams.events.on('agentEvent', (e) => {
    if (e.type === 'rate.limit') warmPark.notePlanLimit(e.status, e.resetsAt)
  })
  const large = new LargeSessions(ports, warmPark, config)
  return { spawner, idlePark, runner, dispatch, stops, mirror, crossAgents, workflows, newThreads: new NewThreadWarm(ports, config), large }
}
