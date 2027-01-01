// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../../platform/logger'
import type { CollectionName, Persistence, StoreShape, ValueName } from '../store'
import { migrateStore } from '../store-migration'
import { ChangedRows } from './changed-rows'
import type { Database } from './database'
import { SavedDocument } from './saved-document'

const RETRY_MS = 5_000
const RETRY_LATER_MS = 30_000
const log = logger('store')

export class RowPersistence implements Persistence {
  public readonly data: StoreShape
  private readonly document: SavedDocument
  private changed = new ChangedRows()
  private batchDepth = 0
  private willSave = false
  private retry: NodeJS.Timeout | undefined
  private isFailing = false

  public constructor(records: Database) {
    this.document = new SavedDocument(records)
    this.data = this.document.load()
    migrateStore(this.data)
    this.changed = this.document.differencesFrom(this.data)
    this.write()
  }

  public save(collection: CollectionName, ...keys: string[]): void {
    this.changed.addRows(collection, keys)
    this.saveSoon()
  }

  public saveValue(name: ValueName): void {
    this.changed.values.add(name)
    this.saveSoon()
  }

  public withBatch<T>(fn: () => T): T {
    this.batchDepth++
    try {
      return fn()
    } finally {
      this.batchDepth--
      if (this.batchDepth === 0 && !this.retry) this.write()
    }
  }

  public saveForgotten(): void {
    this.write()
    if (this.isFailing) return
    try {
      const forgotten = this.document.differencesFrom(this.data)
      if (forgotten.isEmpty) return
      log.error(`changed without being named, saved on exit: ${forgotten.describe()}`)
      this.document.write(this.data, forgotten)
    } catch (error) {
      log.error('the last look on exit failed', error)
    }
  }

  private saveSoon(): void {
    if (this.willSave || this.retry) return
    this.willSave = true
    void Promise.resolve().then(() => {
      this.willSave = false
      if (!this.retry) this.write()
    })
  }

  private write(): void {
    clearTimeout(this.retry)
    this.retry = undefined
    if (this.changed.isEmpty) return
    try {
      this.document.write(this.data, this.changed)
      this.changed = new ChangedRows()
      if (this.isFailing) log.info('saved again')
      this.isFailing = false
    } catch (error) {
      this.failed(error)
    }
  }

  private failed(error: unknown): void {
    if (!this.isFailing) log.error('not saved; retrying', error)
    this.retry = setTimeout(() => this.write(), this.isFailing ? RETRY_LATER_MS : RETRY_MS)
    this.retry.unref()
    this.isFailing = true
  }
}
