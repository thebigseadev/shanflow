// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../../../platform/logger'
import { Database } from '../database'
import { pathOf, type DataFile } from '../data-files'
import { finishFile } from '../finish-file'
import { isSound } from '../inspect'
import type { Patience } from '../patience'
import { removeDatabase } from '../put-in-place'
import { migrate } from '../schema'
import { reasonOf, StorageError } from '../storage-error'
import { ImportedRows } from './imported-rows'
import { OldProfile } from './old-profile'

const log = logger('storage')

export const IMPORTING = '.importing'

export interface ImportedFile {
  path: string
  hasOldRecords: boolean
}

function importRows(path: string, file: DataFile, old: OldProfile): { rows: ImportedRows; oldRecords: number } {
  const db = new Database(path, 'import')
  try {
    return db.transaction(() => {
      migrate(db, file.steps)
      const rows = new ImportedRows(db)
      for (const importer of file.importers) importer(old, rows)
      const oldRecords = rows.count
      file.finish(old, rows)
      return { rows, oldRecords }
    })
  } finally {
    db.close()
  }
}

function assertComplete(path: string, file: DataFile, rows: ImportedRows): void {
  const finished = new Database(path, 'check')
  try {
    if (!rows.areAllIn(finished)) throw new Error('the new database does not hold what was read')
  } finally {
    finished.close()
  }
  if (!isSound(path, file.steps, 'quick_check')) throw new Error('the new database did not pass its check')
}

export function importOldFiles(userData: string, file: DataFile, patience: Patience): ImportedFile {
  const startedAt = performance.now()
  const path = `${pathOf(userData, file)}${IMPORTING}`
  try {
    const old = new OldProfile(userData, patience, file.whenUnreadable)
    const { rows, oldRecords } = importRows(path, file, old)
    assertComplete(path, file, rows)
    finishFile(path)
    old.logSkipped()
    log.info(`${file.name}: ${oldRecords} records imported in ${Math.round(performance.now() - startedAt)} ms`)
    return { path, hasOldRecords: oldRecords > 0 }
  } catch (error) {
    removeDatabase(path)
    throw error instanceof StorageError ? error : new StorageError('import-failed', path, reasonOf(error), error)
  }
}
