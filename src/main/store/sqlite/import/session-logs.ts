// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { AGY_PREFIX, CODEX_PREFIX } from '@shared/engines'
import type { RecordKind } from '../../../ports'
import { recordRow } from '../rows'
import type { ImportedRows } from './imported-rows'
import type { OldProfile } from './old-profile'

const LOG = /^([\w-]+)\.jsonl$/

interface LogFolder {
  folder: string
  kind: RecordKind
  keyOf(fileName: string): string
}

export const agentSessionId = (name: string): string => name.replace(/^codex-/, CODEX_PREFIX).replace(/^agy-/, AGY_PREFIX)

const LOG_FOLDERS: readonly LogFolder[] = [
  { folder: 'rewind-sidecar', kind: 'rewind', keyOf: agentSessionId },
  { folder: 'plan-decision-sidecar', kind: 'plan-decision', keyOf: agentSessionId },
  { folder: 'interrupted', kind: 'partial', keyOf: agentSessionId },
  { folder: 'answered-questions', kind: 'answer', keyOf: agentSessionId },
  { folder: 'codex-turn-work', kind: 'codex-turn', keyOf: agentSessionId },
  { folder: 'nest-records', kind: 'nest', keyOf: (sessionId) => sessionId }
]

export function importLogs(old: OldProfile, rows: ImportedRows, { folder, kind, keyOf }: LogFolder): void {
  for (const { id, path } of old.files(old.path(folder), LOG)) {
    for (const line of old.recordLines(path)) rows.insert('session_records', recordRow(kind, keyOf(id), line))
  }
}

export function importSessionLogs(old: OldProfile, rows: ImportedRows): void {
  for (const logs of LOG_FOLDERS) importLogs(old, rows, logs)
}
