// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { TimelineGloss } from '@shared/protocol'
import type { TimelinePointRecord } from '../../../ports'
import { timelineGlossRow, timelinePointRow } from '../rows'
import type { ImportedRows } from './imported-rows'
import { isRecord, type OldProfile } from './old-profile'

const MAX_FILE_BYTES = 50 * 1024 * 1024
const KEPT_BYTES = 30 * 1024 * 1024
const POINTS = /^([^.]+)\.jsonl$/
const GLOSSES = /^([^.]+)\.gloss\.json$/

export function importTimeline(old: OldProfile, rows: ImportedRows): void {
  const folder = old.path('timeline')
  for (const { id, path } of old.files(folder, POINTS)) {
    for (const line of old.linesWithin(path, MAX_FILE_BYTES, KEPT_BYTES)) {
      const row = old.attempt(path, () => timelinePointRow(id, JSON.parse(line) as TimelinePointRecord))
      if (row && !rows.insert('timeline_points', row)) old.skip(path)
    }
  }
  for (const { id, path } of old.files(folder, GLOSSES)) {
    const glosses = old.json(path)
    if (!isRecord(glosses)) continue
    for (const [pointId, gloss] of Object.entries(glosses)) rows.insert('timeline_glosses', timelineGlossRow(id, pointId, gloss as TimelineGloss))
  }
}
