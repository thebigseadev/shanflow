// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'fs'
import type { FileChange, TimelineGloss, TimelinePoint, TimelinePointFile } from '@shared/protocol'
import { appendLines } from '../platform/append-lines'
import { atomicWriteSync } from '../platform/atomic-write'
import { logger } from '../platform/logger'
import { isApprovalPreview } from '../transcript'
import { readRange, readStoredPoints, summarize, type StoredPoint } from './timeline-file'

const tmlog = logger('timeline-store')

export interface TimelinePointRecord {
  pointId: string
  sessionId: string
  sessionName: string
  checkpointUuid?: string | undefined
  at: number
  promptPreview: string
  files: FileChange[]
}

export interface TimelinePointSummary extends Omit<TimelinePointRecord, 'files'> {
  files: Array<Omit<FileChange, 'hunks'>>
}

const EMPTY_GLOSS: TimelineGloss = { state: 'none' }

const GLOSS_FLUSH_MS = 100

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000

const REPRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000

const MAX_FILE_BYTES = 50 * 1024 * 1024

const TRIM_TO_BYTES = 30 * 1024 * 1024

const CAP_RETRY_MS = 60_000

export class TimelineStore {
  private readonly points = new Map<string, StoredPoint[]>()
  private readonly glosses = new Map<string, Record<string, TimelineGloss>>()
  private readonly glossFlushTimers = new Map<string, NodeJS.Timeout>()
  private readonly prunedAt = new Map<string, number>()
  private readonly capRetryAt = new Map<string, number>()

  public constructor(private readonly dir: string) {}

  public append(projectId: string, record: TimelinePointRecord): void {
    const points = this.load(projectId)
    if (Date.now() - (this.prunedAt.get(projectId) ?? 0) > REPRUNE_INTERVAL_MS)
      this.prune(projectId, points)
    const line = JSON.stringify(record)
    try {
      mkdirSync(this.dir, { recursive: true })
      const offset = appendLines(this.pointsPath(projectId), line + '\n')
      const length = Buffer.byteLength(line)
      points.push({ point: summarize(record), offset, length })
      this.capSize(projectId, points, offset + length + 1)
    } catch (err) {
      tmlog.error(`append failed for project ${projectId}:`, err)
    }
  }

  public discard(projectId: string): void {
    this.points.delete(projectId)
    this.glosses.delete(projectId)
    this.prunedAt.delete(projectId)
    const t = this.glossFlushTimers.get(projectId)
    if (t) {
      clearTimeout(t)
      this.glossFlushTimers.delete(projectId)
    }
    try {
      rmSync(this.pointsPath(projectId), { force: true })
      rmSync(this.glossPath(projectId), { force: true })
    } catch (err) {
      tmlog.error(`discard failed for project ${projectId}:`, err)
    }
  }

  public list(projectId: string): TimelinePointSummary[] {
    return this.load(projectId).map((p) => p.point)
  }

  public find(projectId: string, pointId: string): TimelinePointRecord | undefined {
    const stored = this.load(projectId).find((p) => p.point.pointId === pointId)
    if (!stored) return undefined
    try {
      const line = readRange(this.pointsPath(projectId), stored.offset, stored.length)
      return JSON.parse(line.toString('utf8')) as TimelinePointRecord
    } catch (err) {
      tmlog.error(`point read failed for project ${projectId}:`, err)
      return undefined
    }
  }

  public gloss(projectId: string, pointId: string): TimelineGloss {
    return this.loadGlosses(projectId)[pointId] ?? EMPTY_GLOSS
  }

  public setGloss(projectId: string, pointId: string, gloss: Extract<TimelineGloss, { state: 'ready' | 'failed' }>): void {
    const all = this.loadGlosses(projectId)
    if (all[pointId]?.state === 'ready') return
    all[pointId] = gloss
    if (this.glossFlushTimers.has(projectId)) return
    const t = setTimeout(() => this.flushGloss(projectId), GLOSS_FLUSH_MS)
    t.unref?.()
    this.glossFlushTimers.set(projectId, t)
  }

  public flushGlossWrites(): void {
    for (const projectId of [...this.glossFlushTimers.keys()]) this.flushGloss(projectId)
  }

  private flushGloss(projectId: string): void {
    const t = this.glossFlushTimers.get(projectId)
    if (t) clearTimeout(t)
    this.glossFlushTimers.delete(projectId)
    const all = this.glosses.get(projectId)
    if (!all) return
    try {
      mkdirSync(this.dir, { recursive: true })
      atomicWriteSync(this.glossPath(projectId), JSON.stringify(all, null, 2))
    } catch (err) {
      tmlog.error(`gloss write failed for project ${projectId}:`, err)
    }
  }

  public toTimelinePoint(projectId: string, r: TimelinePointSummary, liveGloss?: TimelineGloss): TimelinePoint {
    const files: TimelinePointFile[] = r.files.map((f) => ({
      path: f.path,
      fileName: f.fileName,
      dir: f.dir,
      changeType: f.changeType,
      additions: f.additions,
      deletions: f.deletions,
      ...(f.outside ? { outside: true } : {})
    }))
    return {
      pointId: r.pointId,
      sessionId: r.sessionId,
      checkpointUuid: r.checkpointUuid,
      sessionName: r.sessionName,
      at: r.at,
      files,
      additions: files.reduce((n, f) => n + f.additions, 0),
      deletions: files.reduce((n, f) => n + f.deletions, 0),
      promptPreview: isApprovalPreview(r.promptPreview) ? '' : r.promptPreview,
      gloss: liveGloss ?? this.gloss(projectId, r.pointId)
    }
  }

  private pointsPath(projectId: string): string {
    return join(this.dir, `${projectId}.jsonl`)
  }

  private glossPath(projectId: string): string {
    return join(this.dir, `${projectId}.gloss.json`)
  }

  private load(projectId: string): StoredPoint[] {
    let cached = this.points.get(projectId)
    if (cached) return cached
    cached = this.readPoints(projectId)
    this.prune(projectId, cached)
    this.capSize(projectId, cached, this.fileSize(projectId))
    this.points.set(projectId, cached)
    return cached
  }

    private readPoints(projectId: string): StoredPoint[] {
    const path = this.pointsPath(projectId)
    try {
      return existsSync(path) ? readStoredPoints(path, MAX_FILE_BYTES, TRIM_TO_BYTES) : []
    } catch (err) {
      tmlog.error(`read failed for project ${projectId}:`, err)
      return []
    }
  }


  private fileSize(projectId: string): number {
    try {
      return statSync(this.pointsPath(projectId)).size
    } catch {
      return 0
    }
  }

  private prune(projectId: string, points: StoredPoint[]): void {
    this.prunedAt.set(projectId, Date.now())
    const cutoff = Date.now() - RETENTION_MS
    const firstKept = points.findIndex((p) => p.point.at >= cutoff)
    const pruned = firstKept < 0 ? points.length : firstKept
    if (pruned > 0 && this.dropFront(projectId, points, pruned))
      tmlog.debug(`pruned ${pruned} aged points for project ${projectId}`)
  }

  private capSize(projectId: string, points: StoredPoint[], size: number): void {
    if (size <= MAX_FILE_BYTES || Date.now() < (this.capRetryAt.get(projectId) ?? 0)) return
    const keep = points.findIndex((p) => size - p.offset <= TRIM_TO_BYTES)
    const drop = keep < 0 ? Math.max(points.length - 1, 0) : keep
    if (this.dropFront(projectId, points, drop)) {
      this.capRetryAt.delete(projectId)
      tmlog.warn(`timeline for ${projectId} over ${MAX_FILE_BYTES} bytes: dropped its ${drop} oldest points`)
    } else this.capRetryAt.set(projectId, Date.now() + CAP_RETRY_MS)
  }

  private dropFront(projectId: string, points: StoredPoint[], count: number): boolean {
    const start = points[count]?.offset ?? Infinity
    if (start === 0 || !this.rewriteTail(projectId, start)) return false
    points.splice(0, count)
    for (const p of points) p.offset -= start
    this.pruneGlosses(projectId, points)
    return true
  }

  private rewriteTail(projectId: string, start: number): boolean {
    try {
      const path = this.pointsPath(projectId)
      const size = statSync(path).size
      atomicWriteSync(path, start < size ? readRange(path, start, size - start) : '')
      return true
    } catch (err) {
      tmlog.error(`prune rewrite failed for project ${projectId}:`, err)
      return false
    }
  }

  private pruneGlosses(projectId: string, points: StoredPoint[]): void {
    const glosses = this.loadGlosses(projectId)
    const keepIds = new Set(points.map((p) => p.point.pointId))
    let glossDropped = false
    for (const id of Object.keys(glosses))
      if (!keepIds.has(id)) {
        delete glosses[id]
        glossDropped = true
      }
    if (glossDropped) this.flushGloss(projectId)
  }

  private loadGlosses(projectId: string): Record<string, TimelineGloss> {
    let cached = this.glosses.get(projectId)
    if (cached) return cached
    cached = {}
    try {
      if (existsSync(this.glossPath(projectId))) {
        cached = JSON.parse(readFileSync(this.glossPath(projectId), 'utf8')) as Record<string, TimelineGloss>
      }
    } catch (err) {
      tmlog.error(`gloss read failed for project ${projectId}:`, err)
    }
    this.glosses.set(projectId, cached)
    return cached
  }
}
