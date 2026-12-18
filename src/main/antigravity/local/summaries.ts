// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { fileURLToPath } from 'node:url'
import { samePath } from '../../platform/path-key'
import { changeStamp, readDb, summariesFile } from './agy-data'

export interface AgySummary {
  agyId: string
  title: string
  folder: string
  lastActiveAt: number
}

interface Row {
  conversation_id: string
  title: string
  preview: string
  workspace_uris: string
  last_modified_time: string
}

const QUERY = `select conversation_id, title, preview, workspace_uris, last_modified_time from conversation_summaries
  where parent_conversation_id = '' and nesting_depth = 0 and step_count > 0`

const FALLBACK_TITLE = 'Antigravity session'

export function agyTime(s: string): number {
  const ms = Date.parse(s.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1'))
  return Number.isNaN(ms) ? 0 : ms
}

const ENCODED_WINDOWS_PATH = /^file:\/\/\/([a-z]%3A(?:%5C|\/).*)$/i

function filePath(uri: string): string | undefined {
  try {
    return fileURLToPath(uri)
  } catch {
    const encoded = ENCODED_WINDOWS_PATH.exec(uri)?.[1]
    if (!encoded) return undefined
    try {
      return decodeURIComponent(encoded)
    } catch {
      return undefined
    }
  }
}

export function agyFolderOf(uris: string): string | undefined {
  try {
    const first: unknown = (JSON.parse(uris) as unknown[])[0]
    return typeof first === 'string' && first.startsWith('file:') ? filePath(first) : undefined
  } catch {
    return undefined
  }
}

function summaryOf(r: Row): AgySummary | undefined {
  const folder = agyFolderOf(r.workspace_uris)
  if (!folder) return undefined
  const title = (r.title || r.preview).trim().split('\n', 1)[0] || FALLBACK_TITLE
  return { agyId: r.conversation_id, title, folder, lastActiveAt: agyTime(r.last_modified_time) }
}

export class AgySummaries {
  private cached: { stamp: string; list: AgySummary[] } | undefined

  public constructor(private readonly dataDirs: () => readonly string[]) {}

  public all(): AgySummary[] {
    const files = this.dataDirs().map(summariesFile)
    const stamp = files.map((f) => `${f}=${changeStamp(f)}`).join('|')
    if (this.cached?.stamp === stamp) return this.cached.list
    const seen = new Set<string>()
    const list: AgySummary[] = []
    for (const file of files)
      for (const r of readDb(file, (db) => db.prepare(QUERY).all() as unknown as Row[], [])) {
        const s = summaryOf(r)
        if (!s || seen.has(s.agyId)) continue
        seen.add(s.agyId)
        list.push(s)
      }
    this.cached = { stamp, list }
    return list
  }

  public inFolder(folder: string): AgySummary[] {
    return this.all().filter((s) => samePath(s.folder, folder))
  }

  public byId(agyId: string): AgySummary | undefined {
    return this.all().find((s) => s.agyId === agyId)
  }
}
