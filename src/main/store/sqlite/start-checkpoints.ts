// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/// <reference types="electron-vite/node" />
import { logger } from '../../platform/logger'
import createCheckpointWorker from './checkpoint-worker?nodeWorker'
import type { Database } from './database'
import type { AppData } from './open-data'

const log = logger('storage')

function checkpointInWorker(file: string): void {
  const worker = createCheckpointWorker({ workerData: file })
  worker.on('error', (error) => log.warn(`${file}: its log stays as it is for now`, error))
}

export function startCheckpoints({ records, history }: AppData): void {
  const start = (db: Database): void => db.checkpointWith(() => checkpointInWorker(db.file))
  start(records)
  start(history)
}
