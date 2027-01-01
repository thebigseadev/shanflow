// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { parentPort, workerData } from 'node:worker_threads'
import { writeBackup } from './backup-file'
import type { BackupReport } from './backup-protocol'
import { reasonOf } from './storage-error'

const report = (message: BackupReport): void => parentPort!.postMessage(message)

for (const file of workerData as readonly string[]) {
  try {
    report({ file, result: writeBackup(file) })
  } catch (error) {
    report({ file, result: 'failed', reason: reasonOf(error) })
  }
}
