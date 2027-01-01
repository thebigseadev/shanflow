// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RecordKind, SessionRecords } from '../ports/session-records'
import { logger } from './logger'

const log = logger('session-records')

export function tryRecords(records: SessionRecords, kind: RecordKind, change: (records: SessionRecords) => void): void
export function tryRecords<T>(records: SessionRecords, kind: RecordKind, read: (records: SessionRecords) => T, otherwise: T): T
export function tryRecords<T>(records: SessionRecords, kind: RecordKind, use: (records: SessionRecords) => T, otherwise?: T): T | undefined {
  try {
    return use(records)
  } catch (error) {
    log.warn(`${kind}: ${error instanceof Error ? error.message : String(error)}`)
    return otherwise
  }
}
