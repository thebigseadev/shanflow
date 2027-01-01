// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { keyedRow } from '../rows'
import type { KeyedTable } from '../schema'
import type { ImportedRows } from './imported-rows'
import { isRecord, type OldProfile } from './old-profile'

function importList(old: OldProfile, rows: ImportedRows, file: string, table: KeyedTable): void {
  const path = old.path(file)
  const list = old.json(path)
  if (list === undefined) return
  if (!Array.isArray(list)) return old.skip(path)
  for (const row of list as unknown[]) {
    const id = isRecord(row) ? row.id : undefined
    if (typeof id !== 'string' || !rows.insert(table, keyedRow(id, row))) old.skip(path)
  }
}

export const importSchedules = (old: OldProfile, rows: ImportedRows): void => importList(old, rows, 'scheduled-tasks.json', 'schedules')

export const importSmartRuns = (old: OldProfile, rows: ImportedRows): void => importList(old, rows, 'smart-runs.json', 'smart_runs')
