// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MessageRecord } from '../../../ports'
import { messagePair, messageRow } from '../rows'
import type { ImportedRows } from './imported-rows'
import type { OldProfile } from './old-profile'

const PAIR = /^((?:(?!__).)+__(?:(?!__).)+)$/
const MESSAGE = /^(\d{1,15})\.json$/

export function importChat(old: OldProfile, rows: ImportedRows): void {
  for (const folder of old.files(old.path('chat'), PAIR)) {
    const [first, second] = folder.id.split('__') as [string, string]
    const pair = messagePair(first, second)
    for (const { id, path } of old.files(folder.path, MESSAGE)) {
      const text = old.text(path)
      if (text === undefined) continue
      const row = old.attempt(path, () => messageRow(pair, Number(id), JSON.parse(text) as MessageRecord))
      if (!row) continue
      while (!rows.insert('messages', row)) row.sent_at = Number(row.sent_at) + 1
    }
  }
}
