// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { SAVED_VALUE, type SavedValues } from '../ports/saved-values'
import { savedValue } from './saved-value'

interface LookedBack {
  rules: number
  sessions: string[]
}

export class LookedBackStore {
  public constructor(private readonly values: SavedValues) {}

  public load(): LookedBack {
    const saved = savedValue(this.values, SAVED_VALUE.requestsLookedBack) as LookedBack | undefined
    return Array.isArray(saved?.sessions) ? saved : { rules: 0, sessions: [] }
  }

  public save(ledger: LookedBack): void {
    this.values.set(SAVED_VALUE.requestsLookedBack, ledger)
  }
}
