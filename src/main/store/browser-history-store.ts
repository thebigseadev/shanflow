// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BrowserHistoryEntry } from '@shared/protocol'
import { bestEffort } from '../platform/best-effort'
import { logger } from '../platform/logger'
import type { BrowserHistoryRows } from '../ports'
import { browserHistoryOf, type SavedValues } from '../ports/saved-values'
import { savedList } from './saved-value'

const log = logger('browser-history')

export class BrowserHistoryStore implements BrowserHistoryRows {
  public constructor(private readonly values: SavedValues) {}

  public load(projectPath: string): BrowserHistoryEntry[] {
    return savedList(this.values, browserHistoryOf(projectPath))
  }

  public save(projectPath: string, rows: readonly BrowserHistoryEntry[]): void {
    void bestEffort(log, 'saving the browser history', () => this.values.set(browserHistoryOf(projectPath), rows))
  }

  public drop(projectPath: string): void {
    this.values.delete(browserHistoryOf(projectPath))
  }
}
