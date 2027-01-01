// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { open } from 'node:fs/promises'
import { logger } from '../../platform/logger'
import { Coalesced } from './coalesced'

const log = logger('storage')

const SYNC_DELAY_MS = 250

async function syncFile(file: string): Promise<void> {
  const handle = await open(file, 'r+')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

export class LogSync {
  private readonly soon = new Coalesced(SYNC_DELAY_MS, () => void this.sync(this.logFile).catch((error: unknown) => this.report(error)))
  private hasFailed = false

  public constructor(
    private readonly logFile: string,
    private readonly sync: (file: string) => Promise<void> = syncFile
  ) {}

  public ask(): void {
    this.soon.ask()
  }

  public stop(): void {
    this.soon.stop()
  }

  private report(error: unknown): void {
    if (this.hasFailed) return
    this.hasFailed = true
    log.warn(`${this.logFile} not synced: ${(error as Error).message}`)
  }
}
