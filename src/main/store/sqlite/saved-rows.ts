// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SavedRows } from '../../ports'
import type { Database } from './database'
import { decoded, keyedRow, upsertSql } from './rows'
import type { KeyedTable } from './schema'

export class SqliteSavedRows<T> implements SavedRows<T> {
  public constructor(
    private readonly db: Database,
    private readonly table: KeyedTable
  ) {}

  public all(): T[] {
    return this.db.all<{ key: string; data: string }>(`SELECT key, data FROM ${this.table} ORDER BY rowid`).flatMap(({ key, data }) => {
      const row = decoded<T>(`${this.table} ${key}`, data)
      return row === undefined ? [] : [row]
    })
  }

  public put(key: string, row: T): void {
    const columns = keyedRow(key, row)
    this.db.run(upsertSql(this.table, columns), ...Object.values(columns))
  }

  public delete(key: string): void {
    this.db.run(`DELETE FROM ${this.table} WHERE key = ?`, key)
  }
}
