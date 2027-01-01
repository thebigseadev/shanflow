// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RecordKind } from '../../../ports'
import { SAVED_VALUE } from '../../../ports/saved-values'
import { recordRow, savedValueRow } from '../rows'
import type { ImportedRows } from './imported-rows'
import { isRecord, type OldFile, type OldProfile } from './old-profile'

const CONVERSATION = /^([\w-]+)\.acp\.jsonl$/
const TURNS = /^([\w-]+)\.turns\.jsonl$/
const PROMPTS = /^([\w-]+)\.prompts\.json$/

const conversationFiles = (old: OldProfile, pattern: RegExp): OldFile[] => old.files(old.path('antigravity', 'conversations'), pattern)

function importConversation(old: OldProfile, insert: (kind: RecordKind, data: string) => void, path: string): void {
  let lastMeta: string | undefined
  for (const line of old.recordLines(path)) {
    const record = old.recordIn(line)
    if (record.k === 'step' && isRecord(record.step)) insert('agy-step', JSON.stringify(record.step))
    else if (record.k === 'meta') lastMeta = line
  }
  if (lastMeta) insert('agy-meta', lastMeta)
}

export function importAntigravity(old: OldProfile, rows: ImportedRows): void {
  const inserter = (key: string) => (kind: RecordKind, data: string) => void rows.insert('session_records', recordRow(kind, key, data))
  for (const { id, path } of conversationFiles(old, CONVERSATION)) importConversation(old, inserter(id), path)
  for (const { id, path } of conversationFiles(old, TURNS)) {
    for (const line of old.recordLines(path)) inserter(id)('agy-turn', line)
  }
  for (const { id, path } of conversationFiles(old, PROMPTS)) {
    const ledger = old.json(path)
    if (ledger !== undefined) inserter(id)('agy-prompts', JSON.stringify(ledger))
  }
}

function sessionsNamedInConversations(old: OldProfile): unknown[] {
  return conversationFiles(old, CONVERSATION).flatMap(({ path }) =>
    old.recordLines(path).map((line) => old.recordIn(line)).filter((record) => record.k === 'meta').map((meta) => meta.acpSessionId)
  )
}

export function importAgyOwnSessions(old: OldProfile, rows: ImportedRows): void {
  const readable = old.skippingUnreadable()
  const listed = readable.json(old.path('antigravity', 'agy-own-sessions.json'))
  const all = [...(Array.isArray(listed) ? (listed as unknown[]) : []), ...sessionsNamedInConversations(readable)]
  const ids = [...new Set(all.filter((id) => typeof id === 'string' && id !== ''))]
  if (ids.length) rows.insert('saved_values', savedValueRow(SAVED_VALUE.agyOwnSessions, ids))
}
