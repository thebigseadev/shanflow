// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../../platform/logger'
import type { StoredSessionMap } from '../../ports'
import type { Database } from './database'
import type { StoredBoard } from './rows'
import { SqliteSavedValues } from './saved-values'

const log = logger('storage')

const VERSION = 1

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

export function isStoredBoard(value: unknown): value is StoredBoard {
  if (!isRecord(value) || value.version !== VERSION) return false
  return [value.stages, value.types, value.topics ?? []].every(Array.isArray)
}

export function isSessionMap(value: unknown): value is StoredSessionMap {
  if (!isRecord(value) || value.version !== VERSION) return false
  return Array.isArray(value.boxes) && Array.isArray(value.guidelines) && isRecord(value.views)
}

export function readAs<T>(data: string, isShape: (value: unknown) => value is T): T | undefined {
  try {
    const value: unknown = JSON.parse(data)
    return isShape(value) ? value : undefined
  } catch {
    return undefined
  }
}

export function keepUnreadable(db: Database, what: string, text: unknown): void {
  const name = `unreadable:${what}:${Date.now()}`
  new SqliteSavedValues(db).set(name, text)
  log.error(`${what} can't be read and starts again; its text stays as the saved value ${name}`)
}
