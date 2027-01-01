// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { NearLimitLedger, NearLimitWarned } from '../ports/near-limit-ledger'
import type { Persistence } from './store'

const withEngine = (e: NearLimitWarned): NearLimitWarned =>
  e.warning.engine === undefined ? { ...e, warning: { ...e.warning, engine: 'claude' } } : e

export class NearLimitLedgerStore implements NearLimitLedger {
  public constructor(private readonly persist: Persistence) {}

  public list(): readonly NearLimitWarned[] {
    return (this.persist.data.nearLimitWarned ?? []).filter((e) => e.warning).map(withEngine)
  }

  public save(entries: readonly NearLimitWarned[]): void {
    this.persist.data.nearLimitWarned = [...entries]
    this.persist.saveValue('nearLimitWarned')
  }
}
