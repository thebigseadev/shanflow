// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ExternalEngine, PlanUsageSample } from '@shared/protocol'
import type { Persistence } from './store'

export class EngineLimitHistoryStore {
  public constructor(private readonly persist: Persistence) {}

  public get(engine: ExternalEngine): PlanUsageSample[] {
    return this.persist.data.engineLimitHistory?.[engine] ?? []
  }

  public save(engine: ExternalEngine, samples: PlanUsageSample[]): void {
    this.persist.data.engineLimitHistory = { ...this.persist.data.engineLimitHistory, [engine]: samples }
    this.persist.saveValue('engineLimitHistory')
  }
}
