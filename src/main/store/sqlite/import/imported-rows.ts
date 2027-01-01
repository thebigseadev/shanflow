// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createHash, type Hash } from 'node:crypto'
import type { Database, SqlValue } from '../database'
import { insertSql, type Columns } from '../rows'

interface TableRead {
  names: string[]
  rows: number
  hash: Hash
}

function hashRow(hash: Hash, values: readonly SqlValue[]): void {
  for (const value of values) hash.update(`${typeof (value ?? null)}:${String(value ?? null)}\0`)
}

const NUMBER_COLUMNS = ['sent_at', 'at', 'auto', 'bytes', 'position']

function fits([column, value]: [string, SqlValue]): boolean {
  if (value === undefined || value === null) return true
  if (!NUMBER_COLUMNS.includes(column)) return typeof value === 'string'
  return typeof value === 'number' && Math.abs(value) <= Number.MAX_SAFE_INTEGER
}

export class ImportedRows {
  private readonly tables = new Map<string, TableRead>()

  public constructor(private readonly db: Database) {}

  public insert(table: string, row: Columns): boolean {
    const values = Object.values(row)
    if (!Object.entries(row).every(fits)) return false
    if (this.db.run(`${insertSql(table, row)} ON CONFLICT DO NOTHING`, ...values) === 0) return false
    const read = this.tables.get(table) ?? { names: Object.keys(row), rows: 0, hash: createHash('sha256') }
    this.tables.set(table, read)
    read.rows++
    hashRow(read.hash, values)
    return true
  }

  public get count(): number {
    return [...this.tables.values()].reduce((sum, { rows }) => sum + rows, 0)
  }

  public areAllIn(finished: Database): boolean {
    return [...this.tables].every(([table, { names, hash }]) => {
      const found = createHash('sha256')
      const sql = `SELECT ${names.join(', ')} FROM ${table} ORDER BY rowid`
      finished.each<Record<string, SqlValue>>(sql, [], (row) => hashRow(found, Object.values(row)))
      return found.digest('hex') === hash.copy().digest('hex')
    })
  }
}
