// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChangesWatchRegistry } from '../changes/changes-watch-registry'
import { forgetSession } from '../windows/main-window'
import { closeReviewWindowIfBound } from '../windows/review-window'
import type { ToolWindowRegistry } from '../windows/tool-windows'

interface SessionClosedDeps {
  toolWindows: Pick<ToolWindowRegistry, 'closeForSession'>
  watchRegistry: Pick<ChangesWatchRegistry, 'drop'>
}

export const sessionClosed =
  ({ toolWindows, watchRegistry }: SessionClosedDeps) =>
  (sessionId: string, archived = false): void => {
    closeReviewWindowIfBound(sessionId)
    toolWindows.closeForSession(sessionId)
    if (archived) return
    forgetSession(sessionId)
    watchRegistry.drop(sessionId)
  }
