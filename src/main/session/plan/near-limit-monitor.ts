// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, AgentEvent, NearLimitWarning } from '@shared/protocol'
import type { NearLimitLedger, NearLimitWarned } from '../../ports/near-limit-ledger'
import { limitWarning, type HeadroomPolicy, type LimitReadingBatch, type PlanWall } from './limit-reading'
import { isStanding, sameCycle, unwarnedWall, walledEntries } from './near-limit-walls'

export class NearLimitMonitor {
  public constructor(
    private readonly ledger: NearLimitLedger,
    private readonly emit: (e: AgentEvent) => void,
    private readonly onArrival: (warnings: NearLimitWarning[]) => void,
    private readonly headroom: HeadroomPolicy
  ) {}

  public onReadings(batch: LimitReadingBatch): void {
    const entries = [...this.prune(Date.now())]
    if (batch.readings.length === 0) return this.retire(entries, batch.engine)
    const headroom = this.headroom(batch.engine, batch.plan)
    const arrived: NearLimitWarning[] = []
    let changed = false
    for (const r of batch.readings) {
      if (100 - r.usedPercent > headroom) continue
      const warning = limitWarning(batch.engine, r)
      const outcome = this.apply(entries, warning)
      if (outcome === 'arrived') arrived.push(warning)
      changed = outcome !== undefined || changed
    }
    if (changed) this.ledger.save(entries)
    if (arrived.length > 0) this.onArrival(arrived)
  }

  public standing(): NearLimitWarning[] {
    return this.prune(Date.now())
      .filter((e) => !e.answered)
      .map((e) => e.warning)
  }

  public answer(windowIds: string[]): void {
    const ids = new Set(windowIds)
    this.ledger.save(this.ledger.list().map((e) => (ids.has(e.warning.windowId) ? { ...e, answered: true } : e)))
  }

  public onWall(wall: PlanWall): void {
    const now = Date.now()
    const entries = [...this.prune(now)]
    const hit = walledEntries(entries, wall)
    const left = hit.filter((e) => !e.answered)
    const unwarned = unwarnedWall(wall, hit, now)
    for (const e of left) entries[entries.indexOf(e)] = { ...e, answered: true }
    if (unwarned.length > 0 || left.length > 0) this.ledger.save([...entries, ...unwarned])
    if (left.length > 0) this.emit({ type: 'plan.nearLimitLeft', windowIds: left.map((e) => e.warning.windowId) })
  }

  private retire(entries: readonly NearLimitWarned[], engine: AgentEngine): void {
    const gone = entries.filter((e) => e.warning.engine === engine && !e.answered)
    if (gone.length === 0) return
    this.ledger.save(entries.filter((e) => !gone.includes(e)))
    this.emit({ type: 'plan.nearLimitLeft', windowIds: gone.map((e) => e.warning.windowId) })
  }

  private apply(entries: NearLimitWarned[], warning: NearLimitWarning): 'arrived' | 'updated' | undefined {
    const i = entries.findIndex((e) => e.warning.engine === warning.engine && sameCycle(e.warning, warning))
    const entry = entries[i]
    if (entry && (entry.answered || (warning.readAt ?? 0) < (entry.warning.readAt ?? 0))) return undefined
    if (entry && JSON.stringify(entry.warning) === JSON.stringify(warning)) return undefined
    if (entry) entries[i] = { ...entry, warning }
    else entries.push({ warning, at: Date.now() })
    this.emit({ type: 'plan.nearLimit', warning })
    return entry ? 'updated' : 'arrived'
  }

  private prune(now: number): readonly NearLimitWarned[] {
    const all = this.ledger.list()
    const live = all.filter((e) => isStanding(e, now))
    if (live.length !== all.length) this.ledger.save(live)
    return live
  }
}
