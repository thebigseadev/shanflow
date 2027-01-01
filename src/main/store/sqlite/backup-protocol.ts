// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface BackupReport {
  file: string
  result: 'written' | 'damaged' | 'failed'
  reason?: string
}
