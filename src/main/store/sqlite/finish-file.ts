// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Database } from './database'
import { syncFileSync } from './put-in-place'

export function finishFile(file: string, change: (db: Database) => void = () => undefined): void {
  const db = new Database(file)
  try {
    db.transaction(() => change(db))
  } finally {
    db.close()
  }
  syncFileSync(file)
}
