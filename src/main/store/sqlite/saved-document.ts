// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ROW_KEY } from '../row-keys'
import { emptyStore, type CollectionName, type StoreShape, type ValueName } from '../store'
import { savedForm } from '../store-migration'
import { ChangedRows } from './changed-rows'
import type { Database } from './database'
import { COLLECTION_TABLE, decoded } from './rows'
import { SqliteSavedRows } from './saved-rows'
import { SqliteSavedValues } from './saved-values'

const COLLECTIONS = Object.keys(COLLECTION_TABLE) as CollectionName[]

const VALUES = Object.keys({
  workspaceTabs: true,
  settings: true,
  lastPlanUsage: true,
  planUsageHistory: true,
  engineLimitHistory: true,
  nearLimitWarned: true,
  guidedCodexThreads: true
} satisfies Record<ValueName, true>) as ValueName[]

function rowsToSave(data: StoreShape, name: CollectionName, only?: ReadonlySet<string>): Map<string, unknown> {
  const keyOf = ROW_KEY[name] as (row: unknown) => string
  const rows = new Map<string, unknown>()
  for (const row of data[name]) {
    const key = keyOf(row)
    if (!rows.has(key) && (!only || only.has(key))) rows.set(key, savedForm(name, row))
  }
  return rows
}

export class SavedDocument {
  private readonly values: SqliteSavedValues

  public constructor(private readonly records: Database) {
    this.values = new SqliteSavedValues(records)
  }

  public load(): StoreShape {
    const rows = COLLECTIONS.map((name) => [name, this.table(name).all()])
    const values = VALUES.map((name) => [name, this.savedValue(name)]).filter(([, value]) => value !== undefined)
    return { ...emptyStore(), ...Object.fromEntries([...rows, ...values]) }
  }

  public write(data: StoreShape, changed: ChangedRows): void {
    this.records.transaction(() => {
      for (const [name, keys] of changed.rows) this.writeRows(data, name, keys)
      for (const name of changed.values) this.values.set(name, savedForm(name, data[name]))
    })
  }

  public differencesFrom(data: StoreShape): ChangedRows {
    const changed = new ChangedRows()
    for (const name of COLLECTIONS) changed.addRows(name, this.differingKeys(data, name))
    for (const name of VALUES) if (this.differs(name, data)) changed.values.add(name)
    return changed
  }

  private table(name: CollectionName): SqliteSavedRows<unknown> {
    return new SqliteSavedRows(this.records, COLLECTION_TABLE[name])
  }

  private writeRows(data: StoreShape, name: CollectionName, keys: ReadonlySet<string>): void {
    const table = this.table(name)
    const rows = rowsToSave(data, name, keys)
    for (const [key, row] of rows) table.put(key, row)
    for (const key of keys) if (!rows.has(key)) table.delete(key)
  }

  private differingKeys(data: StoreShape, name: CollectionName): string[] {
    const table = COLLECTION_TABLE[name]
    const saved = new Map(this.records.all<{ key: string; data: string }>(`SELECT key, data FROM ${table}`).map((row) => [row.key, row.data]))
    const rows = rowsToSave(data, name)
    const changed = [...rows].filter(([key, row]) => saved.get(key) !== JSON.stringify(row)).map(([key]) => key)
    const gone = [...saved].filter(([key, json]) => !rows.has(key) && decoded(`${table} ${key}`, json) !== undefined).map(([key]) => key)
    return [...changed, ...gone]
  }

  private savedValue(name: ValueName): unknown {
    const data = this.valueData(name)
    return data === undefined ? undefined : decoded(`saved value ${name}`, data)
  }

  private differs(name: ValueName, data: StoreShape): boolean {
    const saved = this.valueData(name)
    if (saved === JSON.stringify(savedForm(name, data[name]))) return false
    return saved === undefined || decoded(`saved value ${name}`, saved) !== undefined
  }

  private valueData(name: ValueName): string | undefined {
    return this.records.get<{ data: string }>('SELECT data FROM saved_values WHERE name = ?', name)?.data
  }
}
