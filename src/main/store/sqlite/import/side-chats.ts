// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RecordKind } from '../../../ports'
import { recordRow } from '../rows'
import type { ImportedRows } from './imported-rows'
import { isRecord, type OldProfile } from './old-profile'

const SIDE_CHATS = /^([\w-]+)\.json$/

function insertRecord(rows: ImportedRows, kind: RecordKind, sessionId: string, record: unknown): void {
  rows.insert('session_records', recordRow(kind, sessionId, JSON.stringify(record)))
}

export function importSideChats(old: OldProfile, rows: ImportedRows): void {
  const folder = old.path('asides')
  for (const { id, path } of old.files(folder, SIDE_CHATS)) {
    const kept = old.json(path)
    if (Array.isArray(kept)) insertRecord(rows, 'side-chats', id, { records: kept, deletedTokens: 0 })
    else if (isRecord(kept)) insertRecord(rows, 'side-chats', id, kept)
  }
  const spends = old.path('asides', 'spend.jsonl')
  for (const line of old.recordLines(spends)) {
    const spend = old.recordIn(line)
    if (typeof spend.sessionId === 'string') insertRecord(rows, 'side-chat-spend', spend.sessionId, spend)
    else old.skip(spends)
  }
}
