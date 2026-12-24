// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { OwnQueued, QueuedRow, QueueStore, SavedQueue } from '../ports'
import { atomicWriteSync, loadJsonFileSync } from '../platform/atomic-write'
import { logger } from '../platform/logger'

const log = logger('queue-store')

const QUEUE_FILE = 'queue.json'

type Pictures = Pick<OwnQueued, 'images' | 'pageNotes'>
type StoredRow = QueuedRow & { pictures?: string }

const fileSafe = (id: string): string => id.replace(/[^a-zA-Z0-9_-]/g, '-')
const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e))

export class QueueFileStore implements QueueStore {
  public constructor(private readonly root: string) {}

  public save(sessionId: string, rows: readonly QueuedRow[]): void {
    const dir = this.dir(sessionId)
    try {
      if (rows.length === 0) return rmSync(dir, { recursive: true, force: true })
      mkdirSync(dir, { recursive: true })
      const stored = rows.map((row) => this.store(dir, row))
      atomicWriteSync(join(dir, QUEUE_FILE), JSON.stringify({ sessionId, rows: stored }))
      const kept = new Set([QUEUE_FILE, ...stored.map((row) => row.pictures)])
      for (const file of readdirSync(dir)) if (!kept.has(file)) rmSync(join(dir, file), { force: true })
    } catch (e) {
      log.warn(`[${sessionId.slice(0, 8)}] save failed: ${reason(e)}`)
    }
  }

  public load(): SavedQueue[] {
    try {
      return existsSync(this.root) ? readdirSync(this.root).flatMap((name) => this.read(join(this.root, name))) : []
    } catch (e) {
      log.warn(`load failed: ${reason(e)}`)
      return []
    }
  }

  private store(dir: string, row: QueuedRow): StoredRow {
    if (row.kind === 'inbound' || !(row.item.images?.length || row.item.pageNotes)) return row
    const { images, pageNotes, ...item } = row.item
    const pictures = `${fileSafe(item.clientMsgId)}.pictures.json`
    if (!existsSync(join(dir, pictures))) atomicWriteSync(join(dir, pictures), JSON.stringify({ images, pageNotes }))
    return { kind: 'own', item, pictures }
  }

  private read(dir: string): SavedQueue[] {
    try {
      const loaded = loadJsonFileSync<{ sessionId: string; rows: StoredRow[] }>(join(dir, QUEUE_FILE))
      if (!loaded.present) return []
      const { sessionId, rows } = loaded.value
      return [{ sessionId, rows: rows.map((row) => this.unstore(dir, row)) }]
    } catch (e) {
      log.warn(`${dir}: unreadable: ${reason(e)}`)
      return []
    }
  }

  private unstore(dir: string, { pictures, ...row }: StoredRow): QueuedRow {
    if (row.kind === 'inbound' || !pictures) return row
    const loaded = loadJsonFileSync<Pictures>(join(dir, pictures))
    if (!loaded.present) log.warn(`${dir}: the pictures of ${row.item.clientMsgId} are lost`)
    return loaded.present ? { kind: 'own', item: { ...row.item, ...loaded.value } } : row
  }

  private dir(sessionId: string): string {
    return join(this.root, fileSafe(sessionId))
  }
}
