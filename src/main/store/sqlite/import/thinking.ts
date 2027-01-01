// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ImportedRows } from './imported-rows'
import type { OldProfile } from './old-profile'
import { agentSessionId, importLogs } from './session-logs'

export const importThinking = (old: OldProfile, rows: ImportedRows): void =>
  importLogs(old, rows, { folder: 'thinking-sidecar', kind: 'thinking-text', keyOf: agentSessionId })
