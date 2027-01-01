// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { TimelineGloss, TimelinePoint } from '@shared/protocol'
import type { TimelinePointRecord, TimelinePointSummary, TimelineService } from '../../ports'
import { logger } from '../../platform/logger'
import { timelinePoint } from '../timeline-point'
import type { Database } from './database'
import { decoded, insertSql, timelineGlossRow, timelinePointRow, timelineSummary } from './rows'

const log = logger('timeline-store')

const DAY_MS = 24 * 60 * 60 * 1000
const RETENTION_MS = 30 * DAY_MS
const MAX_BYTES = 50 * 1024 * 1024
const TRIM_TO_BYTES = 48 * 1024 * 1024

const NEWEST_WITHIN = `
  SELECT coalesce(min(CASE WHEN bytes_from_here <= ? THEN id END), max(id)) AS id FROM (
    SELECT id, sum(bytes) OVER (ORDER BY id DESC) AS bytes_from_here FROM timeline_points WHERE project_id = ?
  )`

const GLOSSES_WITHOUT_POINT = `
  DELETE FROM timeline_glosses
  WHERE project_id = ? AND point_id NOT IN (SELECT point_id FROM timeline_points WHERE project_id = ?)`

interface ReadTimeline {
  points: TimelinePointSummary[]
  glosses: Map<string, TimelineGloss>
}

export class SqliteTimelineStore implements TimelineService {
  private readonly prunedAt = new Map<string, number>()
  private readonly read = new Map<string, ReadTimeline>()

  public constructor(private readonly db: Database) {}

  public append(projectId: string, record: TimelinePointRecord): void {
    this.pruneDaily(projectId)
    const row = timelinePointRow(projectId, record)
    this.attempt('append', projectId, () => {
      this.db.run(insertSql('timeline_points', row), ...Object.values(row))
      this.read.get(projectId)?.points.push(timelineSummary(record))
    })
    this.attempt('size cap', projectId, () => this.capSize(projectId))
  }

  public discard(projectId: string): void {
    this.prunedAt.delete(projectId)
    this.read.delete(projectId)
    this.attempt('discard', projectId, () =>
      this.db.transaction(() => {
        this.db.run('DELETE FROM timeline_points WHERE project_id = ?', projectId)
        this.db.run('DELETE FROM timeline_glosses WHERE project_id = ?', projectId)
      })
    )
  }

  public list(projectId: string): TimelinePointSummary[] {
    this.pruneDaily(projectId)
    return [...(this.timeline(projectId)?.points ?? [])]
  }

  public find(projectId: string, pointId: string): TimelinePointRecord | undefined {
    this.pruneDaily(projectId)
    const sql = 'SELECT data FROM timeline_points WHERE project_id = ? AND point_id = ? ORDER BY id LIMIT 1'
    const row = this.attempt('point read', projectId, () => this.db.get<{ data: string }>(sql, projectId, pointId))
    return row && decoded('timeline_points', row.data)
  }

  public gloss(projectId: string, pointId: string): TimelineGloss {
    return this.timeline(projectId)?.glosses.get(pointId) ?? { state: 'none' }
  }

  public setGloss(projectId: string, pointId: string, gloss: Extract<TimelineGloss, { state: 'ready' | 'failed' }>): void {
    if (this.gloss(projectId, pointId).state === 'ready') return
    const row = timelineGlossRow(projectId, pointId, gloss)
    const sql = `${insertSql('timeline_glosses', row)} ON CONFLICT DO UPDATE SET data = excluded.data`
    this.attempt('gloss write', projectId, () => {
      this.db.run(sql, ...Object.values(row))
      this.read.get(projectId)?.glosses.set(pointId, gloss)
    })
  }

  public toTimelinePoint(projectId: string, saved: TimelinePointSummary, liveGloss?: TimelineGloss): TimelinePoint {
    return timelinePoint(saved, liveGloss ?? this.gloss(projectId, saved.pointId))
  }

  private timeline(projectId: string): ReadTimeline | undefined {
    const known = this.read.get(projectId)
    if (known) return known
    const timeline = this.attempt('read', projectId, () => ({ points: this.readPoints(projectId), glosses: this.readGlosses(projectId) }))
    if (timeline) this.read.set(projectId, timeline)
    return timeline
  }

  private readPoints(projectId: string): TimelinePointSummary[] {
    const rows = this.db.all<{ summary: string }>('SELECT summary FROM timeline_points WHERE project_id = ? ORDER BY id', projectId)
    return rows.flatMap(({ summary }) => decoded<TimelinePointSummary>('timeline_points', summary) ?? [])
  }

  private readGlosses(projectId: string): Map<string, TimelineGloss> {
    const rows = this.db.all<{ point_id: string; data: string }>('SELECT point_id, data FROM timeline_glosses WHERE project_id = ?', projectId)
    return new Map(rows.map(({ point_id, data }) => [point_id, decoded<TimelineGloss>('timeline_glosses', data) ?? { state: 'none' }]))
  }

  private pruneDaily(projectId: string): void {
    const now = Date.now()
    if (now - (this.prunedAt.get(projectId) ?? 0) <= DAY_MS) return
    this.prunedAt.set(projectId, now)
    const dropped = this.attempt('prune', projectId, () => this.dropPoints(projectId, 'at < ?', now - RETENTION_MS))
    if (dropped) log.debug(`pruned ${dropped} aged points for project ${projectId}`)
  }

  private capSize(projectId: string): void {
    const total = 'SELECT coalesce(sum(bytes), 0) AS bytes FROM timeline_points WHERE project_id = ?'
    if (this.db.get<{ bytes: number }>(total, projectId)!.bytes <= MAX_BYTES) return
    const { id } = this.db.get<{ id: number }>(NEWEST_WITHIN, TRIM_TO_BYTES, projectId)!
    const dropped = this.dropPoints(projectId, 'id < ?', id)
    log.warn(`timeline for ${projectId} over ${MAX_BYTES} bytes: dropped its ${dropped} oldest points`)
  }

  private dropPoints(projectId: string, which: 'at < ?' | 'id < ?', limit: number): number {
    return this.db.transaction(() => {
      const dropped = this.db.run(`DELETE FROM timeline_points WHERE project_id = ? AND ${which}`, projectId, limit)
      if (dropped === 0) return 0
      this.db.run(GLOSSES_WITHOUT_POINT, projectId, projectId)
      this.read.delete(projectId)
      return dropped
    })
  }

  private attempt<T>(what: string, projectId: string, work: () => T): T | undefined {
    try {
      return work()
    } catch (error) {
      log.error(`${what} failed for project ${projectId}:`, error)
      return undefined
    }
  }
}
