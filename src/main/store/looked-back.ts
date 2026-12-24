// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { atomicWriteSync, loadJsonFileSync } from '../platform/atomic-write'

interface LookedBack {
  rules: number
  sessions: string[]
}

export class LookedBackStore {
  public constructor(private readonly file: string) {}

  public load(): LookedBack {
    const loaded = loadJsonFileSync<LookedBack>(this.file)
    return loaded.present && Array.isArray(loaded.value?.sessions) ? loaded.value : { rules: 0, sessions: [] }
  }

  public save(ledger: LookedBack): void {
    atomicWriteSync(this.file, JSON.stringify(ledger))
  }
}
