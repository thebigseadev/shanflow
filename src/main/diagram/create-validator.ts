// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/// <reference types="electron-vite/node" />
import createCheckWorker from './check-worker?nodeWorker'
import { WorkerDiagramValidator } from './worker-validator'

const WORKER_HEAP_MB = 256
const WORKER_YOUNG_MB = 8

export function createDiagramValidator(): WorkerDiagramValidator {
  return new WorkerDiagramValidator(() =>
    createCheckWorker({ resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB, maxYoungGenerationSizeMb: WORKER_YOUNG_MB } })
  )
}
