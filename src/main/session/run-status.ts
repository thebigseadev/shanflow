// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentRun } from '../ports'
import type { RunRegistry } from './run-registry'
import type { WarmParkManager } from './warm/warm-park'

export interface RunStatusReader {
  isRunning(sessionId: string): boolean
  isMidTurn(sessionId: string): boolean
  isStopped(sessionId: string): boolean
  liveRun(sessionId: string): AgentRun | undefined
  parkedRun(sessionId: string): AgentRun | undefined
  warmHandle(sessionId: string): AgentRun | undefined
  openSteps(sessionId: string): string[]
  resendReply(sessionId: string): void
  turnTargetHint(sessionId: string): string | undefined
  runningIds(): string[]
  parkedSessionIds(): string[]
  backgroundCount(sessionId: string): number
}

export class RunStatus implements RunStatusReader {
  public constructor(
    private readonly registry: RunRegistry,
    private readonly warmPark: WarmParkManager,
    public readonly engineAgents: (sessionId?: string) => number = () => 0,
    private readonly appWork: (sessionId: string) => number = () => 0
  ) {}

  public isRunning(sessionId: string): boolean {
    return this.registry.isRunning(sessionId)
  }

  public isMidTurn(sessionId: string): boolean {
    return this.registry.isRunning(sessionId) || !!this.warmPark.parkedRun(sessionId)?.hasPendingTurns?.()
  }

  public isStopped(sessionId: string): boolean {
    return this.registry.isStopped(sessionId)
  }

  public liveRun(sessionId: string): AgentRun | undefined {
    return this.registry.liveRun(sessionId)
  }

  public parkedRun(sessionId: string): AgentRun | undefined {
    return this.warmPark.parkedRun(sessionId)
  }

  public warmHandle(sessionId: string): AgentRun | undefined {
    return this.registry.liveRun(sessionId) ?? this.warmPark.parkedRun(sessionId)
  }

  public openSteps(sessionId: string): string[] {
    if (!this.isMidTurn(sessionId) || this.isStopped(sessionId)) return []
    return this.warmHandle(sessionId)?.openSteps?.() ?? []
  }

  public resendReply(sessionId: string): void {
    if (this.isMidTurn(sessionId) && !this.isStopped(sessionId)) this.warmHandle(sessionId)?.resendReply?.()
  }

  public backgroundCount(sessionId: string): number {
    return (this.warmHandle(sessionId)?.backgroundTaskCount?.() ?? 0) + this.engineAgents(sessionId) + this.appWork(sessionId)
  }

  public turnTargetHint(sessionId: string): string | undefined {
    return this.registry.target(sessionId)
  }

  public runningIds(): string[] {
    return this.registry.runningIds()
  }

  public midTurnIds(): string[] {
    return [...new Set([...this.runningIds(), ...this.parkedSessionIds().filter((id) => this.isMidTurn(id))])]
  }

  public parkedSessionIds(): string[] {
    return this.warmPark.parkedSessionIds()
  }
}
