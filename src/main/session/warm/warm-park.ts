// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { OptionOverrides, PlanUsage, TaskEndStatus, WarmDescriptor } from '@shared/protocol'
import { SCHEMA_VERSION } from '@shared/protocol'
import { isClaudeSession } from '@shared/engines'
import { fingerprintDiff, fingerprintProvider, fingerprintTouches } from '../../stats/turn-fingerprint'
import type { AgentRun, Ports } from '../../ports'
import type { TurnConfigResolver } from '../turn/turn-config'
import { logger } from '../../platform/logger'
import { EVICT_FREE_MIN_IDLE_MS, MAX_PARKED_RUNS, OLD_LOGIN_RECHECK_MS, PARK_LINGER_MS, PARK_TTL_MS } from './warm-park-timing'
import { ColdWritePredictor } from './cold-write-predictor'
import { IdleAutoCompactScheduler } from '../compact/idle-auto-compact-scheduler'
import type { AutoCompactHost, GateHandOff } from '../compact/idle-auto-compact-types'
import type { PlanLimitPorts, PlanLimitStatus } from '../compact/plan-limit-gate'
import type { ParkedRun, WarmTrace } from './warm-park-types'

const wlog = logger('warm-park')

export const busy = (run: AgentRun): boolean => !!run.hasBackgroundTasks?.() || !!run.hasPendingTurns?.()
const ACCOUNT_AND_FOLDER = ['provider', 'cwd']

type WarmParkManagerPorts = Pick<Ports, 'sessionStore'> & PlanLimitPorts

export interface WarmParkHost {
  isRunning(sessionId: string): boolean
  clearTurnCtx(sessionId: string): void
  notifyWarmth(): void
  folderGone?(sessionId: string): boolean
  planRead?(usage: PlanUsage): void
}

export type WarmTurnStarter = Pick<AutoCompactHost, 'runTurn'>

export class WarmParkManager {
  private parked = new Map<string, ParkedRun>()
  private traces = new Map<string, WarmTrace>()
  private readonly closeAfterCompact = new Set<string>()
  private readonly scheduler: IdleAutoCompactScheduler
  public readonly predictor: ColdWritePredictor
  private starter?: WarmTurnStarter
  private claudeProvider: string | undefined

  public constructor(
    private ports: WarmParkManagerPorts,
    private config: TurnConfigResolver,
    private host: WarmParkHost,
    private readonly maxParked = MAX_PARKED_RUNS
  ) {
    const midTurn = (id: string): boolean => host.isRunning(id) || !!this.parked.get(id)?.run.hasPendingTurns?.()
    this.scheduler = new IdleAutoCompactScheduler(ports, config, { isRunning: midTurn, runTurn: (...a) => this.runTurn(...a) }, {
      isParked: (id) => this.parked.has(id) && !this.onOldLogin(id) && !host.folderGone?.(id),
      warmAt: (id) => this.traces.get(id)?.lastWarm?.at,
      compactionBurnReason: (id) => this.predictor.compactionBurnReason(id),
      readPlan: (id) => this.parked.get(id)?.run.planUsage?.().then((usage) => void (usage && host.planRead?.(usage))).catch(() => undefined)
    })
    this.predictor = new ColdWritePredictor(ports, config, (id) => this.traces.get(id)?.lastWarm)
  }

  public attachTurnStarter(starter: WarmTurnStarter): void {
    this.starter = starter
  }

  public claudeLoginChanged(provider: string): void {
    this.claudeProvider = provider
    for (const id of [...this.parked.keys()]) if (this.onOldLogin(id)) this.expire(id)
  }

  private onOldLogin(sessionId: string): boolean {
    const started = this.claudeProvider && this.keepsCache(sessionId) ? fingerprintProvider(this.traces.get(sessionId)?.fingerprint ?? '') : undefined
    return started !== undefined && started !== this.claudeProvider
  }

  private runTurn(sessionId: string, prompt: string, perCall: OptionOverrides): void {
    if (!this.starter) throw new Error('WarmParkManager used before attachTurnStarter()')
    this.starter.runTurn(sessionId, prompt, perCall)
  }

  public keepsCache(sessionId: string): boolean {
    const session = this.ports.sessionStore.getSession(sessionId)
    return session === undefined || isClaudeSession(session)
  }

  private trace(sessionId: string): WarmTrace {
    const rec = this.traces.get(sessionId) ?? {}
    this.traces.set(sessionId, rec)
    return rec
  }

  public park(sessionId: string, run: AgentRun): void {
    const existing = this.parked.get(sessionId)
    if (existing) {
      clearTimeout(existing.timer)
      this.parked.delete(sessionId)
    }
    const closing = this.closeAfterCompact.delete(sessionId)
    if (!closing) this.makeRoom()
    const fingerprint = this.traces.get(sessionId)?.fingerprint ?? ''
    wlog.debug(`[${sessionId.slice(0, 8)}] idle → PARK warm run (TTL ${PARK_TTL_MS}ms + ${PARK_LINGER_MS}ms linger, pool ${this.parked.size + 1}/${this.maxParked})${closing ? ' → closing, compacted for a full pool' : ''}`)
    const timer = this.armEviction(sessionId, closing ? 0 : PARK_TTL_MS + PARK_LINGER_MS)
    const warm = this.traces.get(sessionId)?.lastWarm
    if (!this.settleWarm(sessionId) && warm) this.stampWarm(sessionId, { ...warm, at: Date.now() })
    this.parked.set(sessionId, { run, fingerprint, timer })
    this.scheduler.arm(sessionId)
    this.host.notifyWarmth()
  }

  private makeRoom(): void {
    const idle = [...this.parked].filter(([, p]) => !busy(p.run)).map(([id]) => id)
    const stale = (id: string): boolean => (this.traces.get(id)?.lastWarm?.at ?? 0) <= Date.now() - EVICT_FREE_MIN_IDLE_MS
    for (let excess = this.parked.size + 1 - this.maxParked; excess > 0 && idle.length; excess--) {
      const free = idle.findIndex((id) => stale(id) && !this.scheduler.hasPendingCompaction(id))
      const victim = idle.splice(Math.max(free, 0), 1)[0]!
      if (free < 0 && this.scheduler.hasPendingCompaction(victim) && this.scheduler.compactNow(victim)) this.closeAfterCompact.add(victim)
      else this.evict(victim)
    }
  }

  public keepAfterCompact(sessionId: string): void {
    this.closeAfterCompact.delete(sessionId)
  }

  public rewarm(sessionId: string): void {
    const parked = this.parked.get(sessionId)
    if (!parked) return
    clearTimeout(parked.timer)
    parked.timer = this.armEviction(sessionId, PARK_TTL_MS + PARK_LINGER_MS)
    const warm = this.traces.get(sessionId)?.lastWarm
    if (warm) this.stampWarm(sessionId, { ...warm, at: Date.now() })
    wlog.debug(`[${sessionId.slice(0, 8)}] parked run answered on its own → warmth restamped`)
    this.scheduler.noteActivity(sessionId)
    this.scheduler.arm(sessionId)
    this.host.notifyWarmth()
  }

  private armEviction(sessionId: string, ms: number): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => this.expire(sessionId), this.onOldLogin(sessionId) ? Math.min(ms, OLD_LOGIN_RECHECK_MS) : ms)
    timer.unref?.()
    return timer
  }

  private expire(sessionId: string): void {
    const parked = this.parked.get(sessionId)
    if (!parked) return
    clearTimeout(parked.timer)
    if (!busy(parked.run)) return this.evict(sessionId)
    wlog.debug(`[${sessionId.slice(0, 8)}] TTL up but background work or a turn is live → HOLD parked run`)
    parked.timer = this.armEviction(sessionId, PARK_LINGER_MS)
  }

  public reArmAutoCompact(sessionId: string): void {
    if (this.parked.has(sessionId)) this.scheduler.arm(sessionId)
  }

  public reArmAllAutoCompact(): void {
    for (const sessionId of this.parked.keys()) this.scheduler.arm(sessionId)
  }

  public armGateWait(sessionId: string, handOff: GateHandOff): void {
    this.scheduler.armGateWait(sessionId, handOff)
  }

  public cancelGateWait(sessionId: string): void {
    this.scheduler.cancelGateWait(sessionId)
  }

  public noteActivity(sessionId: string): void {
    this.scheduler.noteActivity(sessionId)
  }

  public notePlanLimit(status: PlanLimitStatus, resetsAt?: number): void {
    this.scheduler.notePlanLimit(status, resetsAt)
  }

  public tryAdopt(sessionId: string, fingerprint: string, model: string): AgentRun | null {
    const parked = this.parked.get(sessionId)
    if (!parked || !this.keepsCache(sessionId)) return null
    const match = parked.fingerprint === fingerprint
    const keep = busy(parked.run) && !fingerprintTouches(parked.fingerprint, fingerprint, ACCOUNT_AND_FOLDER)
    if (parked.run.steering && (match || keep)) {
      const why = match ? 'fingerprint match' : `busy, kept through ${fingerprintDiff(parked.fingerprint, fingerprint)}`
      wlog.info(`[${sessionId.slice(0, 8)}] runTurn → ADOPT parked (${why}), model=${model}`)
      clearTimeout(parked.timer)
      this.scheduler.cancel(sessionId)
      this.parked.delete(sessionId)
      return parked.run
    }
    const reason = match ? 'run not steerable (no steering)' : fingerprintDiff(parked.fingerprint, fingerprint)
    wlog.info(`[${sessionId.slice(0, 8)}] runTurn → parked MISS (${reason}) → evict + respawn, model=${model}`)
    this.evict(sessionId, 'stopped')
    return null
  }

  public evict(sessionId: string, tasksEnd?: TaskEndStatus): void {
    const parked = this.parked.get(sessionId)
    if (!parked) return
    wlog.debug(`[${sessionId.slice(0, 8)}] EVICT parked warm run`)
    clearTimeout(parked.timer)
    this.scheduler.cancel(sessionId)
    this.parked.delete(sessionId)
    this.traces.delete(sessionId)
    this.host.clearTurnCtx(sessionId)
    parked.run.close?.(tasksEnd)
    this.host.notifyWarmth()
  }

  public forget(sessionId: string): void {
    this.evict(sessionId)
    this.traces.delete(sessionId)
    this.scheduler.forget(sessionId)
    this.host.clearTurnCtx(sessionId)
  }

  public parkedRun(sessionId: string): AgentRun | undefined {
    return this.parked.get(sessionId)?.run
  }

  public parkedRuns(): AgentRun[] {
    return [...this.parked.values()].map((p) => p.run)
  }

  public parkedSessionIds(): string[] {
    return [...this.parked.keys()]
  }

  public recordFingerprint(sessionId: string, fingerprint: string): void {
    if (!this.keepsCache(sessionId)) return
    this.trace(sessionId).fingerprint = fingerprint
  }

  public clearFingerprint(sessionId: string): void {
    const rec = this.traces.get(sessionId)
    if (!rec) return
    delete rec.fingerprint
    if (!rec.lastWarm) this.traces.delete(sessionId)
  }

  public stampWarm(sessionId: string, descriptor: WarmDescriptor): void {
    this.trace(sessionId).lastWarm = descriptor
    const session = this.ports.sessionStore.getSession(sessionId)
    if (session) {
      session.lastWarm = { ...descriptor, schemaVersion: SCHEMA_VERSION }
      this.ports.sessionStore.upsertSession(session)
    }
  }

  public beginWarm(sessionId: string, descriptor: WarmDescriptor): void {
    if (!this.keepsCache(sessionId)) return
    const t = this.trace(sessionId)
    t.replaced ??= { trace: t.lastWarm, persisted: this.ports.sessionStore.getSession(sessionId)?.lastWarm }
    this.stampWarm(sessionId, descriptor)
  }

  public confirmWarm(sessionId: string): void {
    const t = this.traces.get(sessionId)
    if (t) delete t.replaced
  }

  public settleWarm(sessionId: string): boolean {
    const t = this.traces.get(sessionId)
    const replaced = t?.replaced
    if (!t || !replaced) return false
    delete t.replaced
    if (replaced.trace) t.lastWarm = replaced.trace
    else delete t.lastWarm
    const session = this.ports.sessionStore.getSession(sessionId)
    if (session) {
      if (replaced.persisted) session.lastWarm = replaced.persisted
      else delete session.lastWarm
      this.ports.sessionStore.upsertSession(session)
    }
    wlog.debug(`[${sessionId.slice(0, 8)}] warmth restored — the API never answered this turn`)
    return true
  }

  public consumeAutoInitiator(sessionId: string): 'auto-ttl' | undefined {
    return this.scheduler.consumeAutoInitiator(sessionId)
  }

  public dispose(): void {
    for (const p of this.parked.values()) {
      clearTimeout(p.timer)
      p.run.kill()
    }
    this.parked.clear()
    this.scheduler.dispose()
  }
}
