// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/// <reference types="electron-vite/node" />
import { logger } from '../../platform/logger'
import type { AppData } from './open-data'
import { DailyBackup } from './backup'
import type { BackupReport } from './backup-protocol'
import createBackupWorker from './backup-worker?nodeWorker'

const log = logger('storage')

function copyInWorker(files: readonly string[]): void {
  const worker = createBackupWorker({ workerData: files })
  worker.on('message', ({ file, result, reason }: BackupReport) => {
    if (result === 'written') log.info(`${file}: copied`)
    else log.error(`${file}: not copied: ${reason ?? 'it is damaged; the next start repairs it'}`)
  })
  worker.on('error', (error) => log.error('the daily copy failed', error))
}

export function startBackups({ records, history }: AppData): DailyBackup {
  const backup = new DailyBackup([records.file, history.file], copyInWorker)
  backup.start()
  return backup
}
