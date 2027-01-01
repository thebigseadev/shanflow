// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Board, BoardHistoryLine, BoardItem, TimelineGloss } from '@shared/protocol'
import type { MessageRecord, QueuedRow, StoredDraft, StoredSessionMap, TimelinePointRecord, TimelinePointSummary } from '../../ports'
import { logger } from '../../platform/logger'
import type { CollectionName } from '../store'
import type { SqlValue } from './database'
import type { KeyedTable } from './schema'

const log = logger('storage')

export type Columns = Record<string, SqlValue>
export type QueuedRowStored = QueuedRow & { pictures?: string }
export type StoredBoard = Omit<Board, 'items' | 'topics'> & Partial<Pick<Board, 'topics'>>
export type ProjectFolderKind = 'boards' | 'session-maps'

export function insertSql(table: string, row: Columns): string {
  const names = Object.keys(row)
  return `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`
}

export const upsertSql = (table: string, row: Columns): string => `${insertSql(table, row)} ON CONFLICT DO UPDATE SET data = excluded.data`

export function decoded<T>(where: string, data: string): T | undefined {
  try {
    return JSON.parse(data) as T
  } catch {
    log.error(`${where}: a row can't be read; it is left where it is`)
    return undefined
  }
}

export const COLLECTION_TABLE: { readonly [Name in CollectionName]: KeyedTable } = {
  projects: 'projects',
  sessions: 'sessions',
  groups: 'session_groups',
  workspaces: 'workspaces',
  projectLinks: 'project_links',
  permissionPolicies: 'permission_policies',
  browserSiteGrants: 'browser_site_grants',
  hiddenAgentSessionIds: 'hidden_agent_sessions',
  worktrees: 'worktrees'
}

export const keyedRow = (key: string, value: unknown): Columns => ({ key, data: JSON.stringify(value) })

export const savedValueRow = (name: string, value: unknown): Columns => ({ name, data: JSON.stringify(value) })

export const recordRow = (kind: string, key: string, data: string): Columns => ({ kind, key, data })

export type MessagePair = readonly [a: string, b: string]

export function messagePair(from: string, to: string): MessagePair {
  return from < to ? [from, to] : [to, from]
}

const REPORT_TITLE = 'Reported back · '

function isAutomatic({ auto, title, text, fromTitle }: MessageRecord): boolean {
  if (auto || title?.startsWith(REPORT_TITLE)) return true
  return text.startsWith(`${fromTitle} declined your message — “`) && text.endsWith('”')
}

export function messageRow([a, b]: MessagePair, sentAt: number, message: MessageRecord): Columns {
  return { a, b, sent_at: sentAt, auto: isAutomatic(message) ? 1 : 0, data: JSON.stringify(message) }
}

export function timelineSummary(point: TimelinePointRecord): TimelinePointSummary {
  return { ...point, files: point.files.map(({ hunks: _hunks, ...file }) => file) }
}

export function timelinePointRow(projectId: string, point: TimelinePointRecord): Columns {
  const data = JSON.stringify(point)
  const summary = JSON.stringify(timelineSummary(point))
  return { project_id: projectId, point_id: point.pointId, at: point.at, bytes: Buffer.byteLength(data), summary, data }
}

export const timelineGlossRow = (projectId: string, pointId: string, gloss: TimelineGloss): Columns => ({
  project_id: projectId,
  point_id: pointId,
  data: JSON.stringify(gloss)
})

export const projectFolderRow = (kind: ProjectFolderKind, projectId: string, path: string | undefined, folder: string): Columns => ({
  kind,
  project_id: projectId,
  path,
  folder
})

export const boardRow = (projectId: string, board: StoredBoard): Columns => ({ project_id: projectId, data: JSON.stringify(board) })

export type BoardItemRow = Columns & { item_id: string; position: number; data: string }

export const boardItemRow = (projectId: string, item: BoardItem, position: number): BoardItemRow => ({
  project_id: projectId,
  item_id: item.id,
  position,
  data: JSON.stringify(item)
})

export const boardHistoryRow = (projectId: string, line: BoardHistoryLine): Columns => ({
  project_id: projectId,
  item_id: line.itemId,
  data: JSON.stringify(line)
})

export const sessionMapRow = (projectId: string, map: StoredSessionMap): Columns => ({ project_id: projectId, data: JSON.stringify(map) })

export const queuedMessageRow = (sessionId: string, position: number, row: QueuedRowStored): Columns => ({
  session_id: sessionId,
  position,
  data: JSON.stringify(row)
})

export const draftRow = ({ key, body, files }: Omit<StoredDraft, 'parts'>): Columns => keyedRow(key, { key, body, files })
