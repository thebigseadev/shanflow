// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEngine,
  AgentEvent,
  AtRiskEntry,
  ColdWriteRisk,
  OptionOverrides,
  PromptImage,
  SendCommand,
  SendReceipt,
  Session,
  SteerRetractResult,
  StopOptions,
  TaskOutputTail,
  UnstoppedTask
} from '@shared/protocol'
import { sessionEngine } from '@shared/codex'
import { externalEngines, type AgentRun, type AsideForkParams, type CarrySeedParams, type Ports, type SteerControl } from '../../ports'
import type { WarmParkManager } from '../warm/warm-park'
import type { WarmPoolSpawner } from '../warm/warm-pool-spawner'
import type { RunRegistry } from '../run-registry'
import type { RunStatus } from '../run-status'
import type { IdleParkController } from '../warm/idle-park'
import type { TurnRunner } from './turn-runner'
import type { SendExtras, SteerPush, TurnDispatcher } from './turn-dispatch'
import type { PromptMirror } from '../remote-sync/prompt-mirror'
import type { StopFlow } from './stop-flow'
import type { EngineWorkflows } from '../workflows/engine-workflows'
import type { CrossAgents } from '../cross-agent/cross-agents'
import type { NewThreadWarm } from '../warm/new-thread-warm'
import type { TurnEngineParts, TurnEngineState } from './turn-engine-wiring'

export { PREWARM_DEBOUNCE_MS, WARM_FLOOR } from '../warm/warm-pool-spawner'

export class TurnEngine {
  private readonly registry: RunRegistry
  public readonly warmPark: WarmParkManager
  private readonly status: RunStatus
  private readonly spawner: WarmPoolSpawner
  private readonly idlePark: IdleParkController
  private readonly runner: TurnRunner
  private readonly dispatch: TurnDispatcher
  private readonly mirror: PromptMirror
  private readonly stops: StopFlow
  public readonly workflows: EngineWorkflows
  public readonly crossAgents: CrossAgents
  public readonly newThreads: NewThreadWarm

  public constructor(
    private ports: Ports,
    state: TurnEngineState,
    parts: TurnEngineParts
  ) {
    this.registry = state.registry
    this.warmPark = state.warmPark
    this.status = state.status
    this.spawner = parts.spawner
    this.idlePark = parts.idlePark
    this.runner = parts.runner
    this.dispatch = parts.dispatch
    this.mirror = parts.mirror
    this.stops = parts.stops
    this.crossAgents = parts.crossAgents
    this.workflows = parts.workflows
    this.newThreads = parts.newThreads
  }

  public backgroundAgents(sessionId?: string): number { return this.status.engineAgents(sessionId) }
  public isRunning(sessionId: string): boolean {
    return this.status.isRunning(sessionId)
  }

  public liveRun(sessionId: string): AgentRun | undefined {
    return this.status.liveRun(sessionId)
  }

  public parkedRun(sessionId: string): AgentRun | undefined {
    return this.status.parkedRun(sessionId)
  }

  public evictParked(sessionId: string): void {
    this.warmPark.evict(sessionId)
  }

  public dropIdle(engine: AgentEngine): void {
    this.spawner.discardWarmNew()
    for (const id of this.warmPark.parkedSessionIds()) if (this.engineOf(id) === engine) this.warmPark.evict(id)
  }

  public claudeLoginChanged(provider: string): void {
    this.spawner.discardWarmNew()
    this.warmPark.claudeLoginChanged(provider)
  }

  public async settleRevive(sessionId: string): Promise<void> {
    await this.spawner.inFlightRevive(sessionId)?.catch(() => null)
  }

  public runningIds(): string[] {
    return this.status.runningIds()
  }

  public midTurnIds(): string[] { return this.status.midTurnIds() }

  public parkedSessionIds(): string[] {
    return this.status.parkedSessionIds()
  }

  public warmSessionIds(): string[] {
    const ids = new Set([
      ...this.registry.runningIds(),
      ...this.warmPark.parkedSessionIds(),
      ...this.spawner.revivingSessionIds()
    ])
    return [...ids].filter((id) => this.ports.sessionStore.getSession(id) && this.warmPark.keepsCache(id))
  }

  public engineOf(sessionId: string): AgentEngine {
    const session = this.ports.sessionStore.getSession(sessionId)
    return session === undefined ? 'claude' : sessionEngine(session)
  }

  public allRuns(): AgentRun[] {
    return [...this.registry.liveRuns(), ...this.warmPark.parkedRuns()]
  }

  public sendPrompt(
    sessionId: string,
    prompt: string,
    overrides: OptionOverrides = {},
    extras: SendExtras = {}
  ): Promise<SendReceipt> {
    return this.dispatch.sendPrompt(sessionId, prompt, overrides, extras)
  }

  public pushSteer(steering: SteerControl, steer: SteerPush): Promise<void> {
    return this.dispatch.pushSteer(steering, steer)
  }

  public retractSteer(sessionId: string, clientMsgId: string): Promise<SteerRetractResult> {
    return this.dispatch.retractSteer(sessionId, clientMsgId)
  }

  public sendSteersNow(sessionId: string): Promise<void> {
    return this.dispatch.sendSteersNow(sessionId)
  }

  public runCommand(sessionId: string, command: SendCommand): Promise<SendReceipt> {
    return this.dispatch.runCommand(sessionId, command)
  }

  public attachTurn(sessionId: string, turnId: string): boolean {
    if (this.liveRun(sessionId) ?? this.parkedRun(sessionId)) return false
    this.runner.attachTurn(sessionId, turnId)
    return true
  }

  public runTurn(sessionId: string, prompt: string, perCall: OptionOverrides, images?: PromptImage[]): void {
    this.runner.runTurn({ sessionId, prompt, perCall, images })
  }

  public async interrupt(sessionId: string, opts?: StopOptions): Promise<void> {
    await this.stops.interrupt(sessionId, opts)
    if (opts?.endAgents) await this.endBackgroundAgents(sessionId)
  }

  public async endBackgroundAgents(sessionId: string): Promise<void> {
    await Promise.all(externalEngines(this.ports).map((e) => e.endBackgroundAgents?.(sessionId)))
  }

  public async stopTask(sessionId: string, taskId: string, endAll = false): Promise<UnstoppedTask | undefined> {
    if (this.crossAgents.stop(sessionId, taskId) || this.workflows.stop(sessionId, taskId)) return undefined
    if (endAll && this.isRunning(sessionId)) await this.interrupt(sessionId)
    const { codexEngine, antigravityEngine } = this.ports
    const held = codexEngine?.stopBackgroundCommand?.(sessionId, taskId, endAll) || antigravityEngine?.stopBackgroundCommand?.(sessionId, taskId)
    if (held) return held === true ? undefined : held
    await this.stops.stopTask(sessionId, taskId)
    return undefined
  }

  public async taskOutput(sessionId: string, taskId: string): Promise<TaskOutputTail | null> {
    const run = this.liveRun(sessionId) ?? this.parkedRun(sessionId)
    return (await run?.readTaskOutput?.(taskId).catch(() => null)) ?? null
  }

  public detachRun(sessionId: string): void {
    this.stops.detachRun(sessionId)
  }

  public detachForMove(sessionId: string): void {
    this.stops.detachForMove(sessionId)
  }

  public dropSession(sessionId: string): void {
    this.mirror.drop(sessionId)
  }

  public mirrorPrompt(sessionId: string, text: string, ids: string[]): void {
    this.mirror.speak(sessionId, text, ids)
  }

  public preWarmBoot(): void {
    this.spawner.preWarmBoot()
  }

  public preWarm(sessionId: string): void {
    this.spawner.preWarm(sessionId)
  }

  public preWarmNew(projectId: string, options?: OptionOverrides): void {
    this.spawner.preWarmNew(projectId, options)
  }

  public takeWarmNewId(projectId: string): string | undefined {
    return this.spawner.takeWarmNewId(projectId)
  }

  public discardWarmNewFor(projectId: string): void {
    this.spawner.discardWarmNewFor(projectId)
  }

  public reviveAndPark(sessionId: string): Promise<AgentRun | null> {
    return this.spawner.reviveAndPark(sessionId)
  }

  public asideForkParams(sessionId: string): AsideForkParams | null {
    return this.spawner.asideForkParams(sessionId)
  }

  public carrySeedParams(session: Session): Omit<CarrySeedParams, 'agentSessionId'> {
    return this.spawner.carrySeedParams(session)
  }

  public coldWriteRisk(sessionId: string): ColdWriteRisk {
    return this.warmPark.predictor.coldWriteRisk(sessionId)
  }

  public atRiskRoster(): AtRiskEntry[] {
    return this.warmPark.predictor.atRiskRoster()
  }

  public reArmAutoCompact(sessionId: string): void {
    this.warmPark.reArmAutoCompact(sessionId)
  }

  public reArmAllAutoCompact(): void {
    this.warmPark.reArmAllAutoCompact()
  }

  public autoCompactCeilingChanged(scope: { projectId?: string; sessionId?: string } = {}): void {
    for (const s of this.ports.sessionStore.listAllSessions()) {
      if (s.lastAutoCompactAt === undefined) continue
      if ((scope.projectId && s.projectId !== scope.projectId) || (scope.sessionId && s.id !== scope.sessionId)) continue
      delete s.lastAutoCompactAt
      this.ports.sessionStore.upsertSession(s)
      this.warmPark.reArmAutoCompact(s.id)
    }
  }

  private largeParkedSessions(): string[] {
    return this.warmPark.parkedSessionIds().filter((id) => this.isLarge(id))
  }

  public isLarge(sessionId: string, risk?: ColdWriteRisk): boolean {
    const { predictor } = this.warmPark
    const session = this.ports.sessionStore.getSession(sessionId)
    return session !== undefined && predictor.overFloor(session) && predictor.compactionBurnReason(sessionId, {}, risk) === undefined
  }

  public largeParkedSessionCount(): number {
    return this.largeParkedSessions().length
  }

  public async compactLargeSessions(timeoutMs = 60_000): Promise<void> {
    const batch = this.largeParkedSessions().map((id) => {
      this.runner.runTurn({ sessionId: id, prompt: '/compact', perCall: {} })
      return this.registry.released(id)
    })
    await Promise.race([Promise.allSettled(batch), new Promise((r) => setTimeout(r, timeoutMs).unref())])
  }

  public dispose(): void {
    this.crossAgents.dispose()
    this.workflows.dispose()
    this.newThreads.discard()
    this.idlePark.disposeTimers()
    this.registry.dispose()
    this.warmPark.dispose()
  }
}
