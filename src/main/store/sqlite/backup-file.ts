// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { renameSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fsyncDirBestEffort } from '../../platform/atomic-write'
import { isDamage, markDamaged } from './damage'
import { syncFileSync } from './put-in-place'

export type BackupResult = 'written' | 'damaged'

export const backupOf = (file: string): string => `${file}.backup`

function copyChecked(file: string, copy: string): BackupResult {
  const source = new DatabaseSync(file, { readOnly: true, timeout: 5000 })
  try {
    if (source.prepare('PRAGMA quick_check(1)').get()!.quick_check !== 'ok') return 'damaged'
    source.prepare('VACUUM INTO ?').run(copy)
    return 'written'
  } catch (error) {
    if (isDamage(error)) return 'damaged'
    throw error
  } finally {
    source.close()
  }
}

export function writeBackup(file: string): BackupResult {
  const copy = `${backupOf(file)}.tmp`
  rmSync(copy, { force: true })
  try {
    const result = copyChecked(file, copy)
    if (result === 'damaged') {
      markDamaged(file)
      return result
    }
    syncFileSync(copy)
    renameSync(copy, backupOf(file))
    fsyncDirBestEffort(dirname(file))
    return result
  } finally {
    rmSync(copy, { force: true })
  }
}
