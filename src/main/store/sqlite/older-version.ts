// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { SAVED_VALUE } from '../../ports/saved-values'
import type { Database } from './database'
import { savedValueRow } from './rows'
import type { ImportedRows } from './import/imported-rows'
import type { OldProfile } from './import/old-profile'
import { SqliteSavedValues } from './saved-values'

const appJsonChangedAt = (userData: string): number => Math.ceil(statSync(join(userData, 'app.json'), { throwIfNoEntry: false })?.mtimeMs ?? 0)

const stamp = (userData: string): number => Math.max(Date.now(), appJsonChangedAt(userData))

export const importStamp = (old: OldProfile, rows: ImportedRows): void =>
  void rows.insert('saved_values', savedValueRow(SAVED_VALUE.importedAt, stamp(old.root)))

export function olderVersionWorkedSince(records: Database, userData: string): number | undefined {
  const values = new SqliteSavedValues(records)
  const importedAt = values.get(SAVED_VALUE.importedAt)
  if (typeof importedAt !== 'number' || appJsonChangedAt(userData) <= importedAt) return undefined
  values.set(SAVED_VALUE.importedAt, stamp(userData))
  return importedAt
}
