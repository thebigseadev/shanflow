// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { samePath } from '../../platform/path-key'
import { appConversationFile, changeStamp, conversationFile, readDb, summariesFile } from './agy-data'
import { messageAt, numberAt, textAt } from './proto'

export interface AgySummary {
  agyId: string
  title: string
  folder: string
  lastActiveAt: number
  file: string
  elsewhere: boolean
}

export interface AgyWorkflowLink {
  parentAgyId: string
  toolCallId: string
  stepIndex: number
  role: string
}

interface Row {
  conversation_id: string
  title: string
  preview: string
  workspace_uris: string
  last_modified_time: string
  app_data_dir: string
  raw_summary: Uint8Array | null
}

const QUERY = `select conversation_id, title, preview, workspace_uris, last_modified_time, app_data_dir, raw_summary
  from conversation_summaries
  where parent_conversation_id = '' and nesting_depth = 0 and step_count > 0`

const FALLBACK_TITLE = 'Antigravity session'

export function agyTime(s: string): number {
  const ms = Date.parse(s.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1'))
  return Number.isNaN(ms) ? 0 : ms
}

export function workflowLinkOf(raw: Uint8Array | null): AgyWorkflowLink | undefined {
  const link = messageAt(raw ?? undefined, [17, 12, 1])
  const parentAgyId = textAt(link, [1])
  return parentAgyId ? { parentAgyId, toolCallId: textAt(link, [3, 1]), stepIndex: numberAt(link, [2]), role: textAt(link, [4]) } : undefined
}

function folderOf(uris: string): string | undefined {
  try {
    const first: unknown = (JSON.parse(uris) as unknown[])[0]
    if (typeof first !== 'string' || !first.startsWith('file:')) return undefined
    const windows = process.platform === 'win32'
    return fileURLToPath(windows ? first.replace(/%5C/gi, '/') : first, { windows })
  } catch {
    return undefined
  }
}

function stepsOf(dataDir: string, r: Row): Pick<AgySummary, 'file' | 'elsewhere'> | undefined {
  const own = conversationFile(dataDir, r.conversation_id)
  if (existsSync(own)) return { file: own, elsewhere: false }
  const other = r.app_data_dir ? appConversationFile(dataDir, r.app_data_dir, r.conversation_id) : undefined
  return other && existsSync(other) ? { file: other, elsewhere: true } : undefined
}

function summaryOf(dataDir: string, r: Row): AgySummary | undefined {
  if (workflowLinkOf(r.raw_summary)) return undefined
  const folder = folderOf(r.workspace_uris)
  const steps = folder ? stepsOf(dataDir, r) : undefined
  if (!folder || !steps) return undefined
  const title = (r.title || r.preview).trim().split('\n', 1)[0] || FALLBACK_TITLE
  return { agyId: r.conversation_id, title, folder, lastActiveAt: agyTime(r.last_modified_time), ...steps }
}

export class AgySummaries {
  private cached: { stamp: string; list: AgySummary[]; agents: Set<string> } | undefined

  public constructor(private readonly dataDir: () => string) {}

  public all(): AgySummary[] {
    const dataDir = this.dataDir()
    const file = summariesFile(dataDir)
    const stamp = changeStamp(file)
    if (this.cached?.stamp === stamp) return this.cached.list
    const rows = readDb(file, (db) => db.prepare(QUERY).all() as unknown as Row[], [])
    const list = rows.flatMap((r) => summaryOf(dataDir, r) ?? [])
    const agents = new Set(rows.filter((r) => workflowLinkOf(r.raw_summary)).map((r) => r.conversation_id))
    this.cached = { stamp, list, agents }
    return list
  }

  public isWorkflowAgent(agyId: string): boolean {
    this.all()
    return this.cached?.agents.has(agyId) ?? false
  }

  public inFolder(folder: string): AgySummary[] {
    return this.all().filter((s) => samePath(s.folder, folder))
  }

  public byId(agyId: string): AgySummary | undefined {
    const dataDir = this.dataDir()
    const file = summariesFile(dataDir)
    if (this.cached?.stamp === changeStamp(file)) return this.cached.list.find((s) => s.agyId === agyId)
    const row = readDb(file, (db) => db.prepare(`${QUERY} and conversation_id = ?`).get(agyId) as unknown as Row | undefined, undefined)
    return row && summaryOf(dataDir, row)
  }
}
