// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'node:fs'
import { atomicWriteSync, loadJsonFileSync } from '../../platform/atomic-write'
import { logger } from '../../platform/logger'
import type { OwnQueued, QueuedRow, QueueStore, SavedQueue } from '../../ports'
import { FilesOfRow } from '../files-of-row'
import type { Database } from './database'
import { decoded, insertSql, queuedMessageRow, type QueuedRowStored } from './rows'

const log = logger('queue-store')

type Pictures = Pick<OwnQueued, 'images' | 'pageNotes'>

const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e))

export class SqliteQueueStore implements QueueStore {
  public constructor(
    private readonly db: Database,
    private readonly root: string
  ) {}

  public save(sessionId: string, rows: readonly QueuedRow[]): void {
    const files = this.files(sessionId)
    try {
      const stored = rows.map((row) => this.withPicturesApart(files, row))
      this.replace(sessionId, stored)
      files.keepOnly(stored.flatMap(({ pictures }) => pictures ?? []))
    } catch (e) {
      log.warn(`[${sessionId.slice(0, 8)}] save failed: ${reason(e)}`)
    }
  }

  public load(): SavedQueue[] {
    try {
      return this.queues()
    } catch (e) {
      log.warn(`load failed: ${reason(e)}`)
      return []
    }
  }

  private queues(): SavedQueue[] {
    const queues = new Map<string, QueuedRow[]>()
    const rows = this.db.all<{ session_id: string; data: string }>('SELECT session_id, data FROM queued_messages ORDER BY session_id, position')
    for (const { session_id, data } of rows) {
      const row = decoded<QueuedRowStored | null>(`queue of ${session_id}`, data)
      if (row?.item) queues.set(session_id, [...(queues.get(session_id) ?? []), this.withPictures(this.files(session_id), row)])
    }
    return [...queues].map(([sessionId, messages]) => ({ sessionId, rows: messages }))
  }

  private replace(sessionId: string, rows: readonly QueuedRowStored[]): void {
    this.db.transaction(() => {
      this.db.run('DELETE FROM queued_messages WHERE session_id = ?', sessionId)
      rows.forEach((row, position) => {
        const columns = queuedMessageRow(sessionId, position, row)
        this.db.run(insertSql('queued_messages', columns), ...Object.values(columns))
      })
    })
  }

  private withPicturesApart(files: FilesOfRow, row: QueuedRow): QueuedRowStored {
    if (row.kind === 'inbound' || !(row.item.images?.length || row.item.pageNotes)) return row
    const { images, pageNotes, ...item } = row.item
    const pictures = files.nameOf(item.clientMsgId)
    this.writeOnce(files, pictures, { images, pageNotes })
    return { kind: 'own', item, pictures }
  }

  private writeOnce(files: FilesOfRow, name: string, pictures: Pictures): void {
    try {
      if (!existsSync(files.path(name))) atomicWriteSync(files.pathToWrite(name), JSON.stringify(pictures))
    } catch (e) {
      log.warn(`${name} not saved: ${reason(e)}`)
    }
  }

  private withPictures(files: FilesOfRow, { pictures, ...row }: QueuedRowStored): QueuedRow {
    if (row.kind === 'inbound' || !pictures) return row
    return { kind: 'own', item: { ...row.item, ...this.picturesIn(files.path(pictures)) } }
  }

  private picturesIn(path: string): Pictures {
    try {
      const loaded = loadJsonFileSync<Pictures>(path)
      if (loaded.present) return loaded.value
      log.warn(`${path}: the pictures are lost`)
    } catch (e) {
      log.warn(`${path}: the pictures can't be read: ${reason(e)}`)
    }
    return {}
  }

  private files(sessionId: string): FilesOfRow {
    return new FilesOfRow(this.root, sessionId, '.pictures.json')
  }
}
