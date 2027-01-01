// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StoredDraft } from '../../../ports'
import { draftRow, queuedMessageRow, type QueuedRowStored } from '../rows'
import type { ImportedRows } from './imported-rows'
import { isRecord, type OldProfile } from './old-profile'

const FOLDER = /^([\w-]+)$/

export function importQueues(old: OldProfile, rows: ImportedRows): void {
  for (const folder of old.files(old.path('queued-messages'), FOLDER)) {
    const path = `${folder.path}/queue.json`
    const queue = old.json(path)
    if (queue === undefined) continue
    if (!isRecord(queue) || typeof queue.sessionId !== 'string' || !Array.isArray(queue.rows)) {
      old.skip(path)
      continue
    }
    const { sessionId } = queue
    const messages = queue.rows as QueuedRowStored[]
    messages.forEach((message, position) => {
      if (!rows.insert('queued_messages', queuedMessageRow(sessionId, position, message))) old.skip(path)
    })
  }
}

export function importDrafts(old: OldProfile, rows: ImportedRows): void {
  for (const folder of old.files(old.path('unsent-drafts'), FOLDER)) {
    const path = `${folder.path}/draft.json`
    const draft = old.json(path)
    if (draft === undefined) continue
    if (isRecord(draft) && typeof draft.key === 'string') rows.insert('drafts', draftRow(draft as unknown as StoredDraft))
    else old.skip(path)
  }
}
