// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { DatabaseSync, type StatementSync } from 'node:sqlite'
import { Coalesced } from './coalesced'
import { isDamage, markDamaged } from './damage'
import { LogSync } from './log-sync'

export type SqlValue = string | number | null | undefined

export type DatabaseUse = 'live' | 'import' | 'check' | 'undo'

export const IN_MEMORY = ':memory:'

const CHECKPOINT_DELAY_MS = 30_000
const LARGEST_LOG_PAGES = 10_000

const PRAGMAS: Record<DatabaseUse, string> = {
  live: `PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = OFF; PRAGMA secure_delete = ON; PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL; PRAGMA checkpoint_fullfsync = ON`,
  import: 'PRAGMA foreign_keys = OFF; PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF',
  check: '',
  undo: ''
}

const bound = (params: readonly SqlValue[]): Array<string | number | null> => params.map((value) => value ?? null)

export class Database {
  private readonly db: DatabaseSync
  private readonly statements = new Map<string, StatementSync>()
  private readonly log: LogSync | undefined
  private checkpoints: Coalesced | undefined

  public constructor(
    public readonly file: string,
    private readonly use: DatabaseUse = 'live'
  ) {
    this.db = new DatabaseSync(file, { readOnly: use === 'check', defensive: use !== 'import' })
    this.log = use === 'live' && file !== IN_MEMORY ? new LogSync(`${file}-wal`) : undefined
    try {
      this.exec(PRAGMAS[use])
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  public exec(script: string): void {
    this.reportingDamage(() => this.db.exec(script))
  }

  public run(sql: string, ...params: SqlValue[]): number {
    const { changes } = this.reportingDamage(() => this.prepared(sql).run(...bound(params)))
    if (!this.db.isTransaction) this.committed()
    return Number(changes)
  }

  public get<Row>(sql: string, ...params: SqlValue[]): Row | undefined {
    return this.reportingDamage(() => this.prepared(sql).get(...bound(params))) as Row | undefined
  }

  public all<Row>(sql: string, ...params: SqlValue[]): Row[] {
    return this.reportingDamage(() => this.prepared(sql).all(...bound(params))) as Row[]
  }

  public each<Row>(sql: string, params: readonly SqlValue[], visit: (row: Row) => void): void {
    this.reportingDamage(() => {
      for (const row of this.db.prepare(sql).iterate(...bound(params))) visit(row as Row)
    })
  }

  public transaction<T>(fn: () => T): T {
    if (this.db.isTransaction) return fn()
    this.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.exec('COMMIT')
      this.committed()
      return result
    } catch (error) {
      this.rollBack()
      throw error
    }
  }

  public checkpointWith(checkpoint: () => void): void {
    this.exec(`PRAGMA wal_autocheckpoint = ${LARGEST_LOG_PAGES}`)
    this.checkpoints = new Coalesced(CHECKPOINT_DELAY_MS, checkpoint)
  }

  public close(): void {
    this.log?.stop()
    this.checkpoints?.stop()
    this.db.close()
  }

  private committed(): void {
    this.log?.ask()
    this.checkpoints?.ask()
  }

  private rollBack(): void {
    try {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
    } catch {}
  }

  private prepared(sql: string): StatementSync {
    const known = this.statements.get(sql)
    if (known) return known
    const statement = this.db.prepare(sql)
    this.statements.set(sql, statement)
    return statement
  }

  private reportingDamage<T>(work: () => T): T {
    try {
      return work()
    } catch (error) {
      if (this.use === 'live' && this.file !== IN_MEMORY && isDamage(error)) markDamaged(this.file)
      throw error
    }
  }
}
