// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistorySyncMode } from '@shared/protocol'
import type { HistorySyncStatePort } from '../ports/history-sync-state'
import { samePath } from '../platform/path-key'
import type { Persistence } from './store'

export interface PersistedHistorySync {
  mode: HistorySyncMode
  dismissed: string[]
}

const MAX_DISMISSED = 1000
const MODES: readonly HistorySyncMode[] = ['unset', 'auto', 'off']

export class HistorySyncStore implements HistorySyncStatePort {
  public constructor(private readonly persist: Pick<Persistence, 'data' | 'flush'>) {}

  private get saved(): PersistedHistorySync {
    const raw = this.persist.data.historySync
    return {
      mode: raw && MODES.includes(raw.mode) ? raw.mode : 'unset',
      dismissed: Array.isArray(raw?.dismissed) ? raw.dismissed.filter((p) => typeof p === 'string') : []
    }
  }

  private save(next: PersistedHistorySync): void {
    this.persist.data.historySync = next
    this.persist.flush()
  }

  public mode(): HistorySyncMode {
    return this.saved.mode
  }

  public setMode(mode: HistorySyncMode): void {
    if (this.saved.mode !== mode) this.save({ ...this.saved, mode })
  }

  public dismissed(): string[] {
    return this.saved.dismissed
  }

  public dismiss(path: string): void {
    const s = this.saved
    if (s.dismissed.some((p) => samePath(p, path))) return
    this.save({ ...s, dismissed: [...s.dismissed, path].slice(-MAX_DISMISSED) })
  }

  public undismiss(path: string): void {
    const s = this.saved
    const dismissed = s.dismissed.filter((p) => !samePath(p, path))
    if (dismissed.length !== s.dismissed.length) this.save({ ...s, dismissed })
  }
}
