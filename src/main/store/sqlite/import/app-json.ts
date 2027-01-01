// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { reasonOf, StorageError } from '../storage-error'
import { ROW_KEY } from '../../row-keys'
import type { CollectionName } from '../../store'
import { COLLECTION_TABLE, keyedRow, savedValueRow } from '../rows'
import type { ImportedRows } from './imported-rows'
import { isRecord, type OldProfile } from './old-profile'

const FILE = 'app.json'

function parsedDocument(path: string, text: string): Record<string, unknown> {
  try {
    const document: unknown = JSON.parse(text)
    if (isRecord(document)) return document
  } catch (error) {
    throw new StorageError('app-json-unreadable', path, reasonWithoutText(error), error)
  }
  throw new StorageError('app-json-unreadable', path, 'it holds no data')
}

const reasonWithoutText = (error: unknown): string => /at position \d+|end of JSON input/.exec(reasonOf(error))?.[0] ?? 'not JSON'

const isCollection = (name: string): name is CollectionName => Object.hasOwn(COLLECTION_TABLE, name)

function importCollection(name: CollectionName, value: unknown, old: OldProfile, rows: ImportedRows): void {
  const path = old.path(FILE)
  if (!Array.isArray(value)) throw new StorageError('app-json-unreadable', path, `${name} is not a list`)
  const keyOf = ROW_KEY[name] as (row: unknown) => unknown
  for (const row of value) {
    const key = old.attempt(path, () => keyOf(row))
    if (typeof key !== 'string' || !rows.insert(COLLECTION_TABLE[name], keyedRow(key, row))) old.skip(path)
  }
}

export function importAppJson(old: OldProfile, rows: ImportedRows): void {
  const path = old.path(FILE)
  const text = old.text(path)
  if (text === undefined) return
  for (const [name, value] of Object.entries(parsedDocument(path, text))) {
    if (isCollection(name)) importCollection(name, value, old, rows)
    else rows.insert('saved_values', savedValueRow(name, value))
  }
}
