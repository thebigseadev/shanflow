// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { browserHistoryOf, SAVED_VALUE } from '../../../ports/saved-values'
import { savedValueRow } from '../rows'
import type { ImportedRows } from './imported-rows'
import { isRecord, type OldProfile } from './old-profile'

const JSON_FILES: ReadonlyArray<[file: string, name: string]> = [
  ['created-requests.json', SAVED_VALUE.createdRequests],
  ['requests-looked-back.json', SAVED_VALUE.requestsLookedBack],
  ['tool-window-frames.json', SAVED_VALUE.toolWindowFrames]
]

const KNOWN = /^(browser-extension-known)$/
const CHATS_IMPORTED = /^(\.legacy-imported)$/

export function importSingleFiles(old: OldProfile, rows: ImportedRows): void {
  const insert = (name: string, value: unknown): void => void rows.insert('saved_values', savedValueRow(name, value))
  for (const [file, name] of JSON_FILES) {
    const value = old.json(old.path(file))
    if (value !== undefined) insert(name, value)
  }
  const history = old.json(old.path('browser-history.json'))
  if (isRecord(history)) for (const [projectPath, entries] of Object.entries(history)) insert(browserHistoryOf(projectPath), entries)
  if (old.files(old.path(), KNOWN).length > 0) insert(SAVED_VALUE.browserExtensionKnown, true)
  if (old.files(old.path('chat'), CHATS_IMPORTED).length > 0) insert(SAVED_VALUE.legacyChatsImported, true)
  const readable = old.skippingUnreadable()
  const profiles = readable.json(old.path('browser-profiles.json'))
  if (profiles !== undefined) insert(SAVED_VALUE.browserProfiles, profiles)
  const skipped = readable.text(old.path('update-skipped.txt'))?.trim()
  if (skipped) insert(SAVED_VALUE.updateSkipped, skipped)
}
