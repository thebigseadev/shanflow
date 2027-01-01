// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { KeyedRecord, RecordKind, RecordList, SessionRecords } from '../../ports'
import type { Database } from './database'
import { decoded, insertSql, recordRow } from './rows'

const OF_KEY = 'WHERE kind = ? AND key = ?'

export class SqliteSessionRecords implements SessionRecords {
  public constructor(private readonly db: Database) {}

  public append(kind: RecordKind, key: string, record: unknown): void {
    const columns = recordRow(kind, key, JSON.stringify(record))
    this.db.run(insertSql('session_records', columns), ...Object.values(columns))
  }

  public replace(kind: RecordKind, key: string, record: unknown): void {
    this.together(() => {
      this.delete(kind, key)
      this.append(kind, key, record)
    })
  }

  public list(kind: RecordKind, key: string, after = 0): RecordList {
    const sql = `SELECT id, data FROM session_records ${OF_KEY} AND id > ? ORDER BY id`
    const rows = this.db.all<{ id: number; data: string }>(sql, kind, key, after)
    const records = rows.flatMap(({ id, data }) => this.readable(kind, id, data))
    return { last: rows.at(-1)?.id ?? after, records }
  }

  public all(kind: RecordKind): KeyedRecord[] {
    const found: KeyedRecord[] = []
    const sql = 'SELECT id, key, data FROM session_records WHERE kind = ? ORDER BY id'
    this.db.each<{ id: number; key: string; data: string }>(sql, [kind], ({ id, key, data }) => {
      for (const record of this.readable(kind, id, data)) found.push({ key, record })
    })
    return found
  }

  public has(kind: RecordKind, key: string): boolean {
    return this.db.get(`SELECT 1 FROM session_records ${OF_KEY} LIMIT 1`, kind, key) !== undefined
  }

  public copy(kind: RecordKind, from: string, to: string): void {
    const copied = `SELECT kind, ?, data FROM session_records ${OF_KEY} ORDER BY id`
    this.db.run(`INSERT INTO session_records (kind, key, data) ${copied}`, to, kind, from)
  }

  public delete(kind: RecordKind, key: string): void {
    this.db.run(`DELETE FROM session_records ${OF_KEY}`, kind, key)
  }

  public together<T>(fn: () => T): T {
    return this.db.transaction(fn)
  }

  private readable(kind: RecordKind, id: number, data: string): unknown[] {
    const record = decoded<unknown>(`${kind} ${id}`, data)
    return record === undefined ? [] : [record]
  }
}
