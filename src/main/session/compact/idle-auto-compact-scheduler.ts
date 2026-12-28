// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ModelId, Session } from '@shared/protocol'
import { coldWriteFloor } from '@shared/protocol'
import { capsOf, sessionEngine } from '@shared/engines'
import type { Ports } from '../../ports'
import type { TurnConfigResolver } from '../turn/turn-config'
import {
  IMMINENT_COMPACT_IDLE_MS,
  IMMINENT_FILL_FRACTION,
  PARK_TTL_MS,
  WARM_MARGIN_MS
} from '../warm/warm-park-timing'
import type { AutoCompactHost, GateHandOff, WarmState } from './idle-auto-compact-types'
import { PlanLimitGate, type PlanLimitPorts, type PlanLimitStatus } from './plan-limit-gate'
import { logger } from '../../platform/logger'

const wlog = logger('idle-auto-compact')

type ArmBranch = 'fill' | 'ttl'

type IdleAutoCompactSchedulerPorts = Pick<Ports, 'sessionStore'> & PlanLimitPorts

interface AutoCompactRecord {
  timer?: ReturnType<typeof setTimeout> | undefined
  initiator?: 'auto-ttl' | 'auto-fill' | undefined
  tokensAtLastFire?: number | undefined
  lastAutoFireAt?: number | undefined
  gateTimer?: ReturnType<typeof setTimeout> | undefined
  handedOff?: (() => boolean) | undefined
  quiet?: true | undefined
}

export class IdleAutoCompactScheduler {
  private readonly records = new Map<string, AutoCompactRecord>()
  private readonly plan: PlanLimitGate

  public constructor(
    private readonly ports: IdleAutoCompactSchedulerPorts,
    private readonly config: TurnConfigResolver,
    private readonly host: AutoCompactHost,
    private readonly state: WarmState
  ) {
    this.plan = new PlanLimitGate(ports)
  }

  private record(sessionId: string): AutoCompactRecord {
    const rec = this.records.get(sessionId) ?? {}
    this.records.set(sessionId, rec)
    return rec
  }

  private noIdleCompact(sessionId: string): boolean {
    const session = this.ports.sessionStore.getSession(sessionId)
    return session !== undefined && !capsOf(sessionEngine(session)).idleCompact
  }

  private prune(sessionId: string): void {
    const rec = this.records.get(sessionId)
    if (rec && Object.keys(rec).length === 0) this.records.delete(sessionId)
  }

  public arm(sessionId: string): void {
    if (this.noIdleCompact(sessionId)) return
    this.cancel(sessionId)
    const rec = this.records.get(sessionId)
    const handedOff = rec?.handedOff?.() ?? false
    if (rec?.handedOff) {
      delete rec.handedOff
      this.prune(sessionId)
    }
    if (rec?.initiator) {
      delete rec.initiator
      delete rec.tokensAtLastFire
      this.prune(sessionId)
      wlog.debug(`[${sessionId.slice(0, 8)}] FR-54 last auto-compact produced no boundary — latch cleared, retry after the next real turn`)
    }
    const t = handedOff ? this.scheduleNow(sessionId) : this.schedule(sessionId)
    if (t) this.record(sessionId).timer = t
  }

  public armGateWait(sessionId: string, handOff: GateHandOff): void {
    if (this.noIdleCompact(sessionId)) return
    const rec = this.record(sessionId)
    if (rec.gateTimer) return
    const expiresAt = Date.now() + PARK_TTL_MS
    const t = setTimeout(() => this.onGateDue(sessionId, handOff, expiresAt), PARK_TTL_MS - WARM_MARGIN_MS)
    t.unref?.()
    rec.gateTimer = t
  }

  public notePlanLimit(status: PlanLimitStatus, resetsAt?: number): void {
    this.plan.note(status, resetsAt)
  }

  public cancelGateWait(sessionId: string): void {
    const rec = this.records.get(sessionId)
    if (!rec?.gateTimer) return
    clearTimeout(rec.gateTimer)
    delete rec.gateTimer
    this.prune(sessionId)
  }

  public noteActivity(sessionId: string): void {
    const rec = this.records.get(sessionId)
    if (!rec?.quiet) return
    delete rec.quiet
    this.prune(sessionId)
  }

  public cancel(sessionId: string): void {
    const rec = this.records.get(sessionId)
    if (rec?.timer) {
      clearTimeout(rec.timer)
      delete rec.timer
      this.prune(sessionId)
    }
  }

  public forget(sessionId: string): void {
    this.cancel(sessionId)
    this.cancelGateWait(sessionId)
    this.records.delete(sessionId)
  }

  public consumeAutoInitiator(sessionId: string): 'auto-ttl' | 'auto-fill' | undefined {
    const rec = this.records.get(sessionId)
    const tag = rec?.initiator
    if (rec && tag) {
      delete rec.initiator
      this.prune(sessionId)
    }
    return tag
  }

  public hasPendingCompaction(sessionId: string): boolean {
    return this.records.get(sessionId)?.timer !== undefined && typeof this.gate(sessionId) !== 'string'
  }

  public compactNow(sessionId: string): boolean {
    const session = this.gate(sessionId)
    this.cancel(sessionId)
    if (typeof session !== 'string') return this.trigger(sessionId, session, 'ttl')
    this.skip(sessionId, `pool full, evicting instead — ${session}`)
    return false
  }

  public dispose(): void {
    for (const rec of this.records.values()) {
      if (rec.timer) clearTimeout(rec.timer)
      if (rec.gateTimer) clearTimeout(rec.gateTimer)
    }
    this.records.clear()
  }

  private schedule(sessionId: string): ReturnType<typeof setTimeout> | undefined {
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session || !this.config.effectiveOptions(session).autoCompactIdle) return undefined
    if (this.records.get(sessionId)?.quiet) {
      wlog.debug(`[${sessionId.slice(0, 8)}] FR-54 not armed — nothing new since our own auto-compact`)
      return undefined
    }
    const warmAt = this.state.warmAt(sessionId)
    if (warmAt == null) return undefined
    const branch: ArmBranch = this.isImminent(session) ? 'fill' : 'ttl'
    const floorLeft =
      (this.records.get(sessionId)?.lastAutoFireAt ?? -Infinity) + PARK_TTL_MS - WARM_MARGIN_MS - Date.now()
    const delay =
      branch === 'fill'
        ? Math.max(IMMINENT_COMPACT_IDLE_MS, floorLeft)
        : warmAt + PARK_TTL_MS - WARM_MARGIN_MS - Date.now()
    if (delay <= 0) return undefined
    const t = setTimeout(() => this.onDue(sessionId, branch), delay)
    t.unref?.()
    wlog.debug(
      `[${sessionId.slice(0, 8)}] FR-54 auto-compact armed (${branch}), fires in ${Math.round(delay / 60_000)}m`
    )
    return t
  }

  private scheduleNow(sessionId: string): ReturnType<typeof setTimeout> {
    const t = setTimeout(() => this.onDue(sessionId, 'ttl'), 0)
    t.unref?.()
    wlog.debug(`[${sessionId.slice(0, 8)}] FR-54 auto-compact armed (card hand-off), fires now`)
    return t
  }

  private underFloor(session: Session): string | undefined {
    const tokens = session.lastContextTokens ?? 0
    const floor = coldWriteFloor(this.modelOf(session))
    return tokens < floor ? `under ${floor / 1000}k floor (${tokens})` : undefined
  }

  private modelOf(session: Session): ModelId {
    return this.config.effectiveOptions(session).model
  }

  private isImminent(session: Session): boolean {
    const threshold = session.lastAutoCompactAt
    return threshold != null && (session.lastContextTokens ?? 0) >= IMMINENT_FILL_FRACTION * threshold
  }

  private onDue(sessionId: string, branch: ArmBranch): void {
    this.cancel(sessionId)
    const session = this.gate(sessionId)
    if (typeof session === 'string') return this.skip(sessionId, session)
    if (branch === 'fill' && !this.isImminent(session)) {
      this.skip(sessionId, 'no longer imminent — falling back to pre-TTL')
      this.arm(sessionId)
      return
    }
    const reading = this.state.readPlan(sessionId)
    if (reading) void reading.then(() => this.fire(sessionId, branch))
    else this.trigger(sessionId, session, branch)
  }

  private fire(sessionId: string, branch: ArmBranch): void {
    const session = this.gate(sessionId)
    if (typeof session === 'string') this.skip(sessionId, session)
    else this.trigger(sessionId, session, branch)
  }

  private gate(sessionId: string): Session | string {
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session) return 'session gone'
    if (!this.config.effectiveOptions(session).autoCompactIdle) return 'setting off'
    const small = this.underFloor(session)
    if (small) return small
    if (!this.state.isParked(sessionId) || this.host.isRunning(sessionId)) return 'not idle-parked'
    const burn = this.state.compactionBurnReason(sessionId)
    if (burn) return `would burn cold (${burn})`
    if (this.records.get(sessionId)?.tokensAtLastFire === (session.lastContextTokens ?? 0))
      return 'context unchanged since last auto-compact'
    return session
  }

  private skip(sessionId: string, gate: string): void {
    wlog.debug(`[${sessionId.slice(0, 8)}] FR-54 auto-compact SKIP (${gate})`)
  }

  private onGateDue(sessionId: string, handOff: GateHandOff, expiresAt: number): void {
    const rec = this.records.get(sessionId)
    if (rec) {
      delete rec.gateTimer
      this.prune(sessionId)
    }
    const skip = (gate: string): void =>
      wlog.debug(`[${sessionId.slice(0, 8)}] FR-54 card hand-off SKIP (${gate})`)
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session) return skip('session gone')
    if (!this.config.effectiveOptions(session).autoCompactIdle) return skip('setting off')
    const small = this.underFloor(session)
    if (small) return skip(small)
    if (!this.host.isRunning(sessionId)) return skip('run not live')
    const held = this.plan.hold(sessionId, this.modelOf(session), expiresAt, () => this.onGateDue(sessionId, handOff, expiresAt))
    if (held) {
      if (held !== 'skip') this.record(sessionId).gateTimer = held
      return
    }
    if (!handOff.hold()) return skip('card already settled')
    this.record(sessionId).handedOff = () => handOff.held()
    wlog.info(`[${sessionId.slice(0, 8)}] FR-54 card handed off — compacting once its turn parks`)
  }

  private trigger(sessionId: string, session: Session, branch: ArmBranch): boolean {
    const expiresAt = (this.state.warmAt(sessionId) ?? 0) + PARK_TTL_MS
    const held = this.plan.hold(sessionId, this.modelOf(session), expiresAt, () => this.onDue(sessionId, branch))
    if (held) {
      if (held !== 'skip') this.record(sessionId).timer = held
      return false
    }
    const initiator = branch === 'fill' ? 'auto-fill' : 'auto-ttl'
    const rec = this.record(sessionId)
    rec.initiator = initiator
    wlog.info(`[${sessionId.slice(0, 8)}] FR-54 ${initiator} compaction firing`)
    try {
      this.host.runTurn(sessionId, '/compact', {})
    } catch (err) {
      delete rec.initiator
      this.prune(sessionId)
      wlog.warn(`[${sessionId.slice(0, 8)}] FR-54 /compact dispatch failed: ${String(err)}`)
      return false
    }
    rec.tokensAtLastFire = session.lastContextTokens ?? 0
    rec.lastAutoFireAt = Date.now()
    rec.quiet = true
    return true
  }
}
