// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ColdWriteReason, OptionOverrides, PromptImage } from '@shared/protocol'
import type { AgentRun } from '../ports'
import { TurnLifecycles, type IllegalTransition, type TurnLifecycleEvent } from './turn/turn-lifecycle'

export interface TurnCtx {
  prompt: string
  perCall: OptionOverrides
  images?: PromptImage[] | undefined
  autoContinued: boolean
  predictedReason?: ColdWriteReason | undefined
  adoptPending?: boolean
  idleCompaction?: boolean | undefined
}

interface SessionRuntime {
  run?: AgentRun | undefined
  ctx?: TurnCtx | undefined
  target?: string | undefined
}

export class RunRegistry {
  private readonly sessions = new Map<string, SessionRuntime>()
  private readonly releaseWaiters = new Map<string, Array<() => void>>()
  private readonly lifecycles: TurnLifecycles

  private readonly heldOver = new Set<string>()

  public constructor(
    onIllegal: (t: IllegalTransition) => void,
    private readonly onStopHold: (sessionId: string) => void = () => {}
  ) {
    this.lifecycles = new TurnLifecycles(onIllegal)
  }

  private runtime(sessionId: string): SessionRuntime {
    let rec = this.sessions.get(sessionId)
    if (!rec) {
      rec = {}
      this.sessions.set(sessionId, rec)
    }
    return rec
  }

  private clearField(sessionId: string, field: keyof SessionRuntime): void {
    const rec = this.sessions.get(sessionId)
    if (!rec) return
    delete rec[field]
    if (!rec.run && !rec.ctx && rec.target === undefined) this.sessions.delete(sessionId)
  }

  public liveRun(sessionId: string): AgentRun | undefined {
    return this.sessions.get(sessionId)?.run
  }
  public setRun(sessionId: string, run: AgentRun): void {
    this.runtime(sessionId).run = run
  }
  public deleteRun(sessionId: string): void {
    this.clearField(sessionId, 'run')
    const waiters = this.releaseWaiters.get(sessionId) ?? []
    this.releaseWaiters.delete(sessionId)
    for (const resolve of waiters) resolve()
  }
  public released(sessionId: string): Promise<void> {
    if (!this.isRunning(sessionId)) return Promise.resolve()
    return new Promise((resolve) => {
      this.releaseWaiters.set(sessionId, [...(this.releaseWaiters.get(sessionId) ?? []), resolve])
    })
  }
  public isRunning(sessionId: string): boolean {
    return this.sessions.get(sessionId)?.run !== undefined
  }
  public runningIds(): string[] {
    return [...this.sessions].filter(([, rec]) => rec.run).map(([id]) => id)
  }
  public runCount(): number {
    return this.runningIds().length
  }
  public liveRuns(): AgentRun[] {
    return [...this.sessions.values()].map((rec) => rec.run).filter((run): run is AgentRun => run !== undefined)
  }

  public ctx(sessionId: string): TurnCtx | undefined {
    return this.sessions.get(sessionId)?.ctx
  }
  public setCtx(sessionId: string, ctx: TurnCtx): void {
    this.runtime(sessionId).ctx = ctx
  }
  public deleteCtx(sessionId: string): void {
    this.clearField(sessionId, 'ctx')
  }

  public target(sessionId: string): string | undefined {
    return this.sessions.get(sessionId)?.target
  }
  public setTarget(sessionId: string, target: string): void {
    this.runtime(sessionId).target = target
  }
  public deleteTarget(sessionId: string): void {
    this.clearField(sessionId, 'target')
  }

  public advance(sessionId: string, event: TurnLifecycleEvent): void {
    this.changingHold(sessionId, () => {
      if (event === 'detach') this.heldOver.delete(sessionId)
      this.lifecycles.advance(sessionId, event)
    })
  }
  private changingHold(sessionId: string, change: () => void): void {
    const held = this.holdsQueue(sessionId)
    change()
    if (this.holdsQueue(sessionId) !== held) this.onStopHold(sessionId)
  }
  public carryHoldThroughWake(sessionId: string): void {
    if (this.isStopped(sessionId)) this.heldOver.add(sessionId)
  }
  public endCarriedHold(sessionId: string): void {
    this.changingHold(sessionId, () => this.heldOver.delete(sessionId))
  }
  public holdsQueue(sessionId: string): boolean {
    return this.isStopped(sessionId) || this.heldOver.has(sessionId)
  }
  public isStopped(sessionId: string): boolean {
    return this.lifecycles.isStopped(sessionId)
  }
  public isStopping(sessionId: string): boolean {
    return this.lifecycles.stateOf(sessionId) === 'stopping'
  }
  public liftStop(sessionId: string): void {
    this.endCarriedHold(sessionId)
    if (this.lifecycles.stateOf(sessionId) === 'stopped') this.advance(sessionId, 'resume')
  }

  public dispose(): void {
    for (const rec of this.sessions.values()) rec.run?.kill()
    this.sessions.clear()
    this.releaseWaiters.clear()
    this.lifecycles.clear()
    this.heldOver.clear()
  }
}
