// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StoredNestRecord } from '@shared/protocol'
import type { NestRecordStore, SessionRecords } from '../ports'
import { tryRecords } from '../platform/try-records'

const PEER_KINDS: ReadonlySet<string> = new Set<StoredNestRecord['kind']>(['reported', 'detached-child', 'detached-from'])

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const RETIRED_NOTE = 'repeat-refused'

function isRecord(value: unknown): value is StoredNestRecord {
  if (!isObject(value) || typeof value.at !== 'number') return false
  if (value.kind === 'schedule') return isObject(value.note) && typeof value.note.kind === 'string' && value.note.kind !== RETIRED_NOTE
  return typeof value.kind === 'string' && PEER_KINDS.has(value.kind) && typeof value.peerId === 'string' && typeof value.peerTitle === 'string'
}

export class NestRecordsStore implements NestRecordStore {
  public constructor(private readonly records: SessionRecords) {}

  public append(sessionId: string, record: StoredNestRecord): void {
    tryRecords(this.records, 'nest', (records) => records.append('nest', sessionId, record))
  }

  public list(sessionId: string): StoredNestRecord[] {
    return tryRecords(this.records, 'nest', (records) => records.list('nest', sessionId).records, []).filter(isRecord)
  }

  public delete(sessionId: string): void {
    tryRecords(this.records, 'nest', (records) => records.delete('nest', sessionId))
  }
}
