// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { statSync } from 'node:fs'
import { backupOf } from './backup-file'
import { isMarkedDamaged } from './damage'

const FIRST_LOOK_MS = 2 * 60 * 1000
const NEXT_LOOK_MS = 60 * 60 * 1000
const MAX_AGE_MS = 24 * 60 * 60 * 1000

function isDue(file: string): boolean {
  const copiedAt = statSync(backupOf(file), { throwIfNoEntry: false })?.mtimeMs ?? 0
  return Date.now() - copiedAt >= MAX_AGE_MS && !isMarkedDamaged(file)
}

export class DailyBackup {
  private timer: NodeJS.Timeout | undefined

  public constructor(
    private readonly files: readonly string[],
    private readonly copy: (due: readonly string[]) => void
  ) {}

  public start(): void {
    this.lookAfter(FIRST_LOOK_MS)
  }

  public stop(): void {
    clearTimeout(this.timer)
  }

  private lookAfter(ms: number): void {
    this.timer = setTimeout(() => {
      this.lookAfter(NEXT_LOOK_MS)
      const due = this.files.filter(isDue)
      if (due.length > 0) this.copy(due)
    }, ms)
    this.timer.unref()
  }
}
