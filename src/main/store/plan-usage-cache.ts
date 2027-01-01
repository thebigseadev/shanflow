// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlanUsageSample } from '@shared/protocol'
import type { CachedPlanUsage } from '../ports/plan-usage-cache-store'
import type { Persistence } from './store'

export class PlanUsageCacheStore {
  public constructor(private readonly persist: Persistence) {}

  public get(): CachedPlanUsage | undefined {
    return this.persist.data.lastPlanUsage
  }

  public save(cached: CachedPlanUsage): void {
    this.persist.data.lastPlanUsage = cached
    this.persist.saveValue('lastPlanUsage')
  }

  public getHistory(): PlanUsageSample[] {
    return this.persist.data.planUsageHistory ?? []
  }

  public saveHistory(samples: PlanUsageSample[]): void {
    this.persist.data.planUsageHistory = samples
    this.persist.saveValue('planUsageHistory')
  }
}
