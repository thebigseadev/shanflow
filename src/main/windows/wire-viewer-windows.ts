// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ToolWindowFrameStore } from '../ports'
import { wireFileViewerWindow } from './file-viewer-window'
import { wireReviewWindow, type ReviewWindowDeps } from './review-window'
import { wireViewerFrames } from './viewer-frames'

export function wireViewerWindows(deps: ReviewWindowDeps & { frames: ToolWindowFrameStore }): void {
  wireViewerFrames(deps.frames)
  wireReviewWindow(deps)
  wireFileViewerWindow({
    changesOf: (sessionId) => deps.manager().vcs.getChanges(sessionId),
    sessionCwd: deps.sessionCwd,
    acquireWatch: deps.acquireWatch
  })
}
