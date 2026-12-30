// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AnalyticsConsent,
  AnalyticsStatus,
  ReleaseChannel,
  UsageContext,
  UsageCountMetric,
  UsageCrashProcess,
  UsageDims,
  UsageEntry,
  UsageErrorLine,
  UsageEvent,
  UsagePeakMetric,
  UsageSampleMetric
} from '@shared/protocol'
import type { ActivityProbe, MachineIdentity, UsageCounter, UsageStore, UsageTally, UsageTransport } from '../ports'
import { systemClock, type TimerClock } from '../platform/timer-clock'
import { countKeys, isPeakMetric, isSampleMetric } from './usage-keys'
import { UsageLedger, emptyUsage } from './usage-ledger'
import { usageBatch, usageContext } from './usage-payload'
import { ANALYTICS_POLICY, durationBucket, uptimeBucket } from './usage-policy'
import { scrubLogText, type ScrubIdentity } from './error-scrub'
import { LogTrail } from './log-trail'

export interface AnalyticsConfig {
  channel: ReleaseChannel
  appVersion: string
  platform: string
  osVersion: string
  arch: string
  who: ScrubIdentity
}

export interface AnalyticsPorts {
  store: UsageStore
  transport: UsageTransport
  activity: ActivityProbe
  identity: MachineIdentity
}

const noop = (): void => undefined

export class AnalyticsService implements UsageCounter {
  private readonly ledger: UsageLedger
  private sending: Promise<void> = Promise.resolve()
  private readonly taken = new Set<UsageTally>()
  private saveTimer: (() => void) | null = null
  private cancelBatch = noop
  private cancelMinute = noop
  private readonly crashed = new Set<UsageCrashProcess>()
  private readonly trail = new LogTrail()
  private startedAt = 0
  private lastSendAt = Number.NEGATIVE_INFINITY

  public constructor(
    private readonly config: AnalyticsConfig,
    private readonly ports: AnalyticsPorts,
    private readonly clock: TimerClock = systemClock
  ) {
    this.ledger = new UsageLedger(config.channel === 'dev' ? emptyUsage() : ports.store.load())
  }

  public start(openedByUpdate = false): void {
    if (this.ledger.state.running && !openedByUpdate) this.event({ name: 'unclean_exit' })
    this.startedAt = this.clock.now()
    void this.send()
    this.count('app.launched')
    this.activate()
  }

  public stop(): void {
    this.cancelBatch()
    this.cancelMinute()
    if (this.taken.size > 0) {
      for (const tally of [...this.taken].reverse()) this.ledger.restore(tally)
      this.taken.clear()
      this.touch()
    }
    if (this.saveTimer) this.save()
  }

  public quit(via: 'user' | 'shutdown', busy: boolean): Promise<void> | undefined {
    if (this.isOn()) {
      delete this.ledger.state.running
      this.event({ name: 'quit', via, uptime: uptimeBucket(this.clock.now() - this.startedAt), busy })
    }
    if (via === 'shutdown' || !this.isOn()) {
      this.stop()
      return undefined
    }
    this.cancelBatch()
    this.cancelMinute()
    let cancel = noop
    const timeUp = new Promise<void>((done) => (cancel = this.clock.after(ANALYTICS_POLICY.quitSendMs, done)))
    return Promise.race([this.send(), timeUp]).then(() => {
      cancel()
      this.stop()
    })
  }

  public status(): AnalyticsStatus {
    return { channel: this.config.channel, consent: this.consent() }
  }

  public setConsent(on: boolean): AnalyticsStatus {
    if (this.config.channel === 'dev') return this.status()
    if (!on && this.isOn()) this.sayTurnedOff()
    this.ledger.state.consent = on
    if (!on) this.deactivate()
    this.save()
    if (on) this.activate()
    return this.status()
  }

  public record(entry: UsageEntry): void {
    if (entry.kind === 'count') this.count<UsageCountMetric>(entry.metric, entry.dims)
    else if (entry.kind === 'peak') this.peak(entry.metric, entry.value)
    else if (entry.kind === 'sample') this.sample(entry.metric, entry.ms)
  }

  public count<M extends UsageCountMetric>(metric: M, dims?: UsageDims<M>): void {
    const keys = countKeys(metric, dims)
    if (!this.isOn() || keys.length === 0) return
    this.ledger.count(this.clock.now(), keys)
    this.touch()
    if (metric === 'turn.sent' && this.clock.now() - this.lastSendAt >= ANALYTICS_POLICY.turnSendGapMs) {
      void this.send()
      this.scheduleBatch()
    }
  }

  public peak(metric: UsagePeakMetric, value: number): void {
    if (!this.isOn() || !isPeakMetric(metric) || !Number.isFinite(value)) return
    this.ledger.peak(this.clock.now(), metric, value)
    this.touch()
  }

  public sample(metric: UsageSampleMetric, ms: number): void {
    if (!this.isOn() || !isSampleMetric(metric) || !Number.isFinite(ms)) return
    this.ledger.sample(this.clock.now(), metric, durationBucket(ms))
    this.touch()
  }

  public crash(process: UsageCrashProcess): void {
    if (this.crashed.has(process)) return
    this.crashed.add(process)
    this.event({ name: 'crash', process })
  }

  public logLine(level: UsageErrorLine['level'] | 'info', scope: string, text: string): void {
    if (!this.isOn()) return
    const at = this.clock.now()
    const scrub = (raw: string): string => scrubLogText(raw, this.config.who)
    if (level !== 'info') {
      this.ledger.error(at, { level, scope: scope.slice(0, ANALYTICS_POLICY.scopeMax), text: scrub(text) }, () => this.trail.before(at, text, scrub))
      this.touch()
    }
    if (level !== 'error') this.trail.add(at, scope, text)
  }

  private send(): Promise<void> {
    if (!this.isOn()) return this.sending
    const now = this.clock.now()
    this.lastSendAt = now
    this.ledger.dropBefore(now - ANALYTICS_POLICY.retainMs)
    const tally = this.ledger.take()
    if (tally) this.taken.add(tally)
    this.sending = this.sending.then(async () => {
      if (tally) await this.post(tally, now)
      this.save()
    })
    return this.sending
  }

  private consent(): AnalyticsConsent {
    if (this.config.channel === 'dev') return 'off'
    return this.ledger.state.consent === false ? 'off' : 'on'
  }

  private isOn(): boolean {
    return this.consent() === 'on'
  }

  private activate(): void {
    if (!this.isOn()) return
    if (!this.ledger.state.announced) {
      this.ledger.state.announced = true
      this.event({ name: 'first_launch' })
    }
    this.ledger.state.running = true
    this.save()
    this.scheduleBatch()
    this.scheduleMinute()
    void this.send()
  }

  private sayTurnedOff(): void {
    const now = this.clock.now()
    this.ledger.clear()
    this.ledger.count(now, countKeys('usage.turnedOff'))
    const tally = this.ledger.take()
    if (!tally) return
    this.sending = this.sending.then(async () => {
      await this.ports.transport.send(usageBatch(await this.context(), tally, now))
    })
  }

  private deactivate(): void {
    this.ledger.clear()
    delete this.ledger.state.running
    this.taken.clear()
    this.cancelBatch()
    this.cancelMinute()
  }

  private event(event: UsageEvent): void {
    if (!this.isOn()) return
    this.ledger.event(this.clock.now(), event)
    this.save()
  }

  private async post(tally: UsageTally, now: number): Promise<void> {
    const context = await this.context()
    if (!this.taken.has(tally)) return
    const result = await this.ports.transport.send(usageBatch(context, tally, now))
    if (this.taken.delete(tally) && result === 'retry') this.ledger.restore(tally)
  }

  private async context(): Promise<UsageContext> {
    const { appVersion, platform, osVersion, arch } = this.config
    return usageContext({
      machine: await this.ports.identity.id(),
      appVersion,
      channel: this.config.channel === 'stable' ? 'stable' : 'eap',
      platform,
      osVersion,
      arch
    })
  }

  private scheduleBatch(): void {
    this.cancelBatch()
    this.cancelBatch = this.clock.after(ANALYTICS_POLICY.batchMs, () => {
      void this.send()
      this.scheduleBatch()
    })
  }

  private scheduleMinute(): void {
    this.cancelMinute()
    this.cancelMinute = this.clock.after(ANALYTICS_POLICY.minuteMs, () => {
      if (this.isOn() && this.ports.activity.isActive()) {
        this.ledger.addMinute(this.clock.now())
        this.touch()
      }
      this.scheduleMinute()
    })
  }

  private touch(): void {
    this.saveTimer ??= this.clock.after(ANALYTICS_POLICY.saveDelayMs, () => this.save())
  }

  private save(): void {
    this.saveTimer?.()
    this.saveTimer = null
    this.ports.store.save(this.ledger.state)
  }
}
