// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readDb, summariesFile } from '../antigravity/local/agy-data'
import { agyFolderOf, agyTime } from '../antigravity/local/summaries'

export const MAX_AGY_CONVERSATIONS = 5000

const QUERY = `select conversation_id, workspace_uris, last_modified_time from conversation_summaries
  where parent_conversation_id = '' and nesting_depth = 0 and step_count > 0
  order by last_modified_time desc limit ?`

interface Row {
  conversation_id: string
  workspace_uris: string
  last_modified_time: string
}

export interface AgyFolderHistory {
  cwd: string
  count: number
  newest: number
}

export function antigravityHistory(dataDirs: readonly string[], max = MAX_AGY_CONVERSATIONS): AgyFolderHistory[] {
  const seen = new Set<string>()
  const byFolder = new Map<string, AgyFolderHistory>()
  for (const dir of dataDirs) {
    const rows = readDb(summariesFile(dir), (db) => db.prepare(QUERY).all(max) as unknown as Row[], [])
    for (const r of rows) {
      if (seen.has(r.conversation_id)) continue
      seen.add(r.conversation_id)
      const cwd = agyFolderOf(r.workspace_uris)
      if (cwd === undefined) continue
      const at = agyTime(r.last_modified_time)
      const e = byFolder.get(cwd) ?? { cwd, count: 0, newest: 0 }
      e.count += 1
      e.newest = Math.max(e.newest, at)
      byFolder.set(cwd, e)
    }
  }
  return [...byFolder.values()]
}
