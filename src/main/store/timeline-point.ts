// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { TimelineGloss, TimelinePoint, TimelinePointFile } from '@shared/protocol'
import type { TimelinePointSummary } from '../ports'
import { isApprovalPreview } from '../transcript'

type PointFile = TimelinePointSummary['files'][number]

const pointFile = ({ path, fileName, dir, changeType, additions, deletions, outside }: PointFile): TimelinePointFile => ({
  path,
  fileName,
  dir,
  changeType,
  additions,
  deletions,
  ...(outside ? { outside: true } : {})
})

export function timelinePoint(saved: TimelinePointSummary, gloss: TimelineGloss): TimelinePoint {
  const files = saved.files.map(pointFile)
  return {
    pointId: saved.pointId,
    sessionId: saved.sessionId,
    checkpointUuid: saved.checkpointUuid,
    sessionName: saved.sessionName,
    at: saved.at,
    files,
    additions: files.reduce((sum, file) => sum + file.additions, 0),
    deletions: files.reduce((sum, file) => sum + file.deletions, 0),
    promptPreview: isApprovalPreview(saved.promptPreview) ? '' : saved.promptPreview,
    gloss
  }
}
