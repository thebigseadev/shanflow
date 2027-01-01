// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'node:fs'
import { Database } from './database'
import { isDamage } from './damage'
import { refuseNewer, versionOf } from './schema'

export type DatabaseCheck = 'quick_check' | 'integrity_check'

const passes = (db: Database, check: DatabaseCheck): boolean => Object.values(db.get<object>(`PRAGMA ${check}(1)`)!)[0] === 'ok'

const useFor = (file: string): 'undo' | 'check' => (existsSync(`${file}-journal`) ? 'undo' : 'check')

export function isSound(file: string, steps: readonly string[], check: DatabaseCheck | undefined): boolean {
  let db: Database | undefined
  try {
    db = new Database(file, useFor(file))
    refuseNewer(db, steps)
    db.get('SELECT count(*) FROM sqlite_schema')
    const wasEverFinished = versionOf(db) > 0
    return wasEverFinished && (check === undefined || passes(db, check))
  } catch (error) {
    if (isDamage(error)) return false
    throw error
  } finally {
    db?.close()
  }
}
