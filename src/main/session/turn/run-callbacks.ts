// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { asAgentSessionId, sessionRoot, type AgentEngine, type AgentEvent } from '@shared/protocol'
import { sessionEngine } from '@shared/engines'
import type { AgentReport, AppToolServer, CommandsEnded, CompactNote, ModeInEffect, Ports, RunCallbacks, SubAgentCallbacks, TurnCompleteInfo } from '../../ports'
import { buildTaskNotification } from '../../transcript'
import { BackgroundNote } from '../compact/background-note'
import type { CompactionWindowResolver } from '../compact/compaction-window'
import { nearLimitFor } from '../plan/near-limit-walls'
import type { RunRegistry } from '../run-registry'
import type { EngineWorkflows } from '../workflows/engine-workflows'
import type { CrossAgentHost, CrossAgents } from '../cross-agent/cross-agents'
import type { IdleParkController } from '../warm/idle-park'
import type { WarmParkManager } from '../warm/warm-park'
import { autoDeniedEntry } from '../gates/settled-card'
import { appToolServers } from './app-tool-servers'
import type { StopUnsend } from './stop-unsend'
import type { TurnConfigResolver } from './turn-config'
import type { TurnSeams } from './turn-seams'
import { recoveredSteer } from './turn-events'
import { UsageRecorder } from './turn-usage'

type RunCallbackPorts = Pick<
  Ports,
  | 'browser'
  | 'claudeSkills'
  | 'compactNoteAddOn'
  | 'computer'
  | 'computerHost'
  | 'diagramValidator'
  | 'files'
  | 'interrupted'
  | 'nearLimitLedger'
  | 'projectStore'
  | 'providers'
  | 'remoteBridge'
  | 'sessionStore'
  | 'settings'
  | 'subagents'
  | 'transcripts'
  | 'usage'
>

export interface RunCallbackParts {
  registry: RunRegistry
  warmPark: WarmParkManager
  compaction: CompactionWindowResolver
  idlePark: IdleParkController
  unsend: Pick<StopUnsend, 'settle'>
  workflows?: Pick<EngineWorkflows, 'start' | 'noteCard'> | undefined
  crossAgents?: Pick<CrossAgents, 'start' | 'noteCard'> | undefined
  wake?: CrossAgentHost['wake'] | undefined
  commandsEnded?: ((sessionId: string, ...ended: Parameters<CommandsEnded>) => void) | undefined
}

export class RunCallbackFactory {
  public readonly appTools: readonly AppToolServer[]
  private readonly usage: UsageRecorder

  public constructor(
    private readonly ports: RunCallbackPorts,
    private readonly config: TurnConfigResolver,
    private readonly seams: TurnSeams,
    private readonly parts: RunCallbackParts
  ) {
    this.usage = new UsageRecorder(ports, (id) => parts.registry.ctx(id)?.predictedReason)
    this.appTools = appToolServers(seams, ports, config, parts)
  }

  public forSession(
    sessionId: string,
    projectPath: string,
    stashAgentSessionId?: (agentSessionId: string) => void,
    { foreign }: { foreign?: true } = {}
  ): RunCallbacks {
    const { gates, events } = this.seams
    const { compaction } = this.parts
    const diagrams = this.ports.diagramValidator
    return {
      ...(diagrams ? { checkDiagram: (code: string) => diagrams.check(code) } : {}),
      emit: (e) => this.emit(e),
      status: this.seams.status.reporterFor(sessionId),
      requestPermission: (req) => gates.requestPermission(sessionId, projectPath, foreign ? { ...req, foreign } : req),
      askQuestion: (input, toolUseId, signal) => gates.askQuestion(sessionId, input, toolUseId, signal),
      askUserInput: (questions, toolUseId, signal, anchor) =>
        gates.askUserInput(sessionId, questions, toolUseId, { signal, anchor }),
      onAutoDenied: (denial, anchor) => gates.recordSettled(sessionId, autoDeniedEntry(denial, anchor)),
      elicit: (req, signal) => gates.elicit(sessionId, req, signal),
      onOwnMessage: () => gates.asyncQuestions.replied(sessionId),
      appTools: this.appTools,
      onAgentSessionId: (agentSessionId) => this.adoptAgentSessionId(sessionId, agentSessionId, stashAgentSessionId),
      onTurnComplete: (info) => this.turnComplete(sessionId, info),
      onStartFailed: () => this.ports.usage?.count('engine.startFailed', { engine: this.engineOf(sessionId) }),
      ...this.subAgentCallbacks(sessionId),
      compactNote: this.compactNote(sessionId),
      onInterruptedPartial: (id, text) => {
        const s = this.ports.sessionStore.getSession(sessionId)
        if (s?.agentSessionId) this.ports.interrupted.record(s.agentSessionId, id, text)
      },
      consumeAutoInitiator: () =>
        this.parts.registry.ctx(sessionId)?.prompt === '/compact'
          ? this.parts.warmPark.consumeAutoInitiator(sessionId)
          : undefined,
      hasCeiling: () => compaction.hasCeiling(sessionId),
      onAutoCompactAt: (threshold) => compaction.observe(threshold, sessionId),
      onChangePoint: (point) => events.publish('changePoint', sessionId, point),
      onExitPlanModeResolved: (toolUseId, plan) => events.publish('exitPlanResolved', sessionId, toolUseId, plan),
      onModeInEffect: (report) => this.modeInEffect(sessionId, report),
      onWorktreeMove: (to) => events.publish('worktreeMoved', sessionId, to),
      listSkillNames: (path) => this.ports.files.skillNames(path),
      onInitSkills: (cwd, names) => this.ports.claudeSkills?.noteInit(cwd, names),
      onRawSdkMessage: (raw) => this.ports.remoteBridge?.tee(sessionId, raw)
    }
  }

  private agentReported(sessionId: string, report: AgentReport): void {
    const { taskId, title, status, durationMs } = report
    void this.parts.wake?.(sessionId, buildTaskNotification(report), { taskId, toolUseId: taskId, kind: 'agent', title, status, durationMs })
  }

  private modeInEffect(sessionId: string, { mode, asked, refused }: ModeInEffect): void {
    this.ports.settings.saveSessionOptions(sessionId, { permissionMode: mode })
    this.emit({ type: 'sessions.refreshed' })
    this.emit({ type: 'note.added', sessionId, note: { id: 'mode-in-effect:' + randomUUID(), kind: 'mode', mode, asked, refused } })
  }

  private compactNote(sessionId: string): CompactNote | undefined {
    const { compactNoteAddOn: addOn, nearLimitLedger, providers, sessionStore, settings } = this.ports
    const isOn = (): boolean => settings.getSettings().autoCompactBackground
    if (!addOn || this.engineOf(sessionId) !== 'claude' || !isOn()) return undefined
    const isNearLimit = (): boolean => {
      const session = sessionStore.getSession(sessionId)
      if (!session || !nearLimitLedger || providers?.hasKey('claude')) return false
      return nearLimitFor(nearLimitLedger.list(), 'claude', this.config.effectiveOptions(session).model, Date.now())
    }
    const { registry } = this.parts
    const isIdleCompaction = (): boolean => registry.isRunning(sessionId) && !!registry.ctx(sessionId)?.idleCompaction
    return { addOn, rules: new BackgroundNote({ isOn, isNearLimit, isIdleCompaction }) }
  }

  private engineOf(sessionId: string): AgentEngine {
    const session = this.ports.sessionStore.getSession(sessionId)
    return session ? sessionEngine(session) : 'claude'
  }

  private emit(e: AgentEvent): void {
    if (e.type === 'usage' && this.usage.remember(e)) this.parts.warmPark.reArmAutoCompact(e.sessionId)
    if (e.type === 'question.asked' && e.async) this.seams.gates.asyncQuestions.asked(e.sessionId, e.requestId, e.questions)
    if (e.type === 'action.started') {
      this.parts.crossAgents?.noteCard(e.sessionId, e.action)
      this.parts.workflows?.noteCard(e.sessionId, e.action)
    }
    this.seams.emit(e)
    this.seams.events.publish('agentEvent', e)
  }

  private adoptAgentSessionId(sessionId: string, agentSessionId: string, stash?: (id: string) => void): void {
    const { sessionStore } = this.ports
    const s = sessionStore.getSession(sessionId)
    if (!s) {
      stash?.(agentSessionId)
      return
    }
    if (s.agentSessionId === agentSessionId) return
    if (s.agentSessionId && sessionStore.repointAgentSessionId) {
      sessionStore.repointAgentSessionId(sessionId, agentSessionId)
      return
    }
    s.agentSessionId = asAgentSessionId(agentSessionId)
    sessionStore.upsertSession(s)
  }

  private turnComplete(sessionId: string, info: TurnCompleteInfo): void {
    const { warmPark, registry, idlePark, unsend } = this.parts
    for (const s of info.returnedSteers ?? []) this.seams.events.publish('steerRecovered', sessionId, recoveredSteer(s))
    if (!info.unanswered) {
      warmPark.confirmWarm(sessionId)
      if (!registry.liveRun(sessionId)) warmPark.rewarm(sessionId)
    }
    idlePark.onTurnComplete(sessionId, info)
    unsend.settle(sessionId, info)
  }

  private subAgentCallbacks(sessionId: string): SubAgentCallbacks {
    const { sessionStore, subagents, transcripts } = this.ports
    return {
      backgroundAgents: { report: (r) => this.agentReported(sessionId, r), ended: () => this.seams.events.publish('backgroundAgentsEnded', sessionId) },
      onCommandsEnded: (ends) => this.parts.commandsEnded?.(sessionId, ends),
      onSubAgentMessage: (raw) => {
        const s = sessionStore.getSession(sessionId)
        if (s?.agentSessionId) subagents.record(s.agentSessionId, raw)
      },
      subAgentDroppedTokens: (agentId) => {
        const s = sessionStore.getSession(sessionId)
        if (!s?.agentSessionId) return 0
        return transcripts.subAgentDroppedTokens(sessionRoot(s), s.agentSessionId, agentId)
      }
    }
  }
}
