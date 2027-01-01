// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionRecords } from '../ports/session-records'

let kept: SessionRecords | undefined

export function keepSessionRecordsIn(records: SessionRecords): void {
  kept = records
}

export function sessionRecords(): SessionRecords {
  if (!kept) throw new Error('Session records are used before the data is open')
  return kept
}
