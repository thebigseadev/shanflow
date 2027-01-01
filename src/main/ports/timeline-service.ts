// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { FileChange, TimelineGloss, TimelinePoint } from '@shared/protocol'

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

export interface TimelineService {
  append(projectId: string, record: TimelinePointRecord): void
  list(projectId: string): TimelinePointSummary[]
  find(projectId: string, pointId: string): TimelinePointRecord | undefined
  gloss(projectId: string, pointId: string): TimelineGloss
  setGloss(
    projectId: string,
    pointId: string,
    gloss: Extract<TimelineGloss, { state: 'ready' | 'failed' }>
  ): void
  toTimelinePoint(projectId: string, r: TimelinePointSummary, liveGloss?: TimelineGloss): TimelinePoint
  discard?(projectId: string): void
}
