// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { DatabaseSync } from 'node:sqlite'
import { isDamage, markDamaged } from './damage'

export function checkpoint(file: string): void {
  const db = new DatabaseSync(file, { timeout: 5000 })
  try {
    db.exec('PRAGMA synchronous = NORMAL; PRAGMA checkpoint_fullfsync = ON; PRAGMA wal_checkpoint(PASSIVE)')
  } catch (error) {
    if (isDamage(error)) markDamaged(file)
    throw error
  } finally {
    db.close()
  }
}
