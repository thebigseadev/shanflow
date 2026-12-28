// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ModelId } from '@shared/protocol'
import { planWindows, type PlanWindow } from '@shared/plan-windows'
import type { Ports } from '../../ports'
import { PARK_TTL_MS, PLAN_RESET_GRACE_MS } from '../warm/warm-park-timing'
import { logger } from '../../platform/logger'

const plog = logger('idle-auto-compact')

export type PlanLimitStatus = 'allowed' | 'allowed_warning' | 'rejected'

export type PlanLimitPorts = Pick<Ports, 'planUsageCache' | 'providers'>

export class PlanLimitGate {
  private refusedUntil = 0

  public constructor(private readonly ports: PlanLimitPorts) {}

  public note(status: PlanLimitStatus, resetsAt?: number): void {
    if (status !== 'rejected') this.refusedUntil = 0
    else this.refusedUntil = resetsAt === undefined ? Date.now() + PARK_TTL_MS : epochMs(resetsAt)
  }

  public hold(sessionId: string, model: ModelId, expiresAt: number, retry: () => void): ReturnType<typeof setTimeout> | 'skip' | undefined {
    const until = Math.max(this.refusedUntil, this.usedUpUntil(model))
    if (Date.now() >= until) return undefined
    const id = sessionId.slice(0, 8)
    const goAt = until + PLAN_RESET_GRACE_MS
    if (goAt > expiresAt - PLAN_RESET_GRACE_MS) {
      plog.debug(`[${id}] FR-54 SKIP (plan limit resets after the cache expires)`)
      return 'skip'
    }
    const t = setTimeout(retry, goAt - Date.now())
    t.unref?.()
    plog.debug(`[${id}] FR-54 held for the plan-limit reset — retries in ${Math.round((goAt - Date.now()) / 60_000)}m`)
    return t
  }

  private usedUpUntil(model: ModelId): number {
    const usage = this.ports.planUsageCache?.get()?.usage
    if (!usage || this.ports.providers?.hasKey('claude')) return 0
    const usedUp = planWindows(usage).filter((w) => w.bucket.utilization >= 100 && limits(w, model))
    return Math.max(0, ...usedUp.map((w) => Date.parse(w.bucket.resetsAt) || 0))
  }
}

const limits = (w: PlanWindow, model: ModelId): boolean =>
  w.modelLabel === undefined || model.toLowerCase().includes(w.modelLabel.toLowerCase())

function epochMs(at: number): number {
  return at < 1e12 ? at * 1000 : at
}
