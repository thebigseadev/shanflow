// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SavedValues } from '../../ports'
import type { Database } from './database'
import { savedValueRow, upsertSql } from './rows'

export class SqliteSavedValues implements SavedValues {
  public constructor(private readonly db: Database) {}

  public get(name: string): unknown {
    const row = this.db.get<{ data: string }>('SELECT data FROM saved_values WHERE name = ?', name)
    if (!row) return undefined
    try {
      return JSON.parse(row.data)
    } catch {
      throw new Error(`The saved value ${name} can't be read`)
    }
  }

  public set(name: string, value: unknown): void {
    const columns = savedValueRow(name, value)
    this.db.run(upsertSql('saved_values', columns), ...Object.values(columns))
  }

  public delete(name: string): void {
    this.db.run('DELETE FROM saved_values WHERE name = ?', name)
  }
}
