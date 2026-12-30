// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AppSettings, CommitCarry, DiffIgnore, DiffLayout, DiffScope, MdView, RecapMode } from '@shared/protocol'
import {
  markReviewWindowReady,
  onReviewSignal,
  openReviewWindow,
  reviewBoundSessionId
} from '../../windows/review-window'
import type { HandlerContext, HandlersFor } from '../handler-context'

function pickEnum<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : undefined
}

export function reviewHandlers(
  ctx: HandlerContext
): HandlersFor<'openReviewWindow' | 'reviewWindowReady' | 'readReviewFile' | 'saveReviewViewPrefs'> {
  return {
    openReviewWindow: (sessionId: string, file?: string, carry?: CommitCarry) => openReviewWindow(sessionId, file, carry),
    reviewWindowReady: () => markReviewWindowReady(),
    readReviewFile: (sessionId: string, relPath: string) => ctx.readReviewFile(sessionId, relPath),
    saveReviewViewPrefs: (prefs: {
      layout?: DiffLayout
      scope?: DiffScope
      mdView?: MdView
      recapMode?: RecapMode
      ignore?: DiffIgnore
    }) => {
      const patch: Partial<AppSettings> = {}
      const layout = pickEnum(prefs.layout, ['unified', 'split'] as const)
      if (layout) patch.reviewDiffLayout = layout
      const scope = pickEnum(prefs.scope, ['changes', 'full', 'raw'] as const)
      if (scope) patch.reviewDiffScope = scope
      const mdView = pickEnum(prefs.mdView, ['code', 'preview'] as const)
      if (mdView) patch.reviewMdView = mdView
      const recapMode = pickEnum(prefs.recapMode, ['brief', 'files', 'technical'] as const)
      if (recapMode) patch.reviewRecapMode = recapMode
      const ignore = pickEnum(prefs.ignore, ['none', 'space', 'blank', 'all'] as const)
      if (ignore) patch.reviewDiffIgnore = ignore
      ctx.settingsStore.saveSettings(patch)
      if (ignore) {
        const bound = reviewBoundSessionId()
        if (bound) onReviewSignal(bound, 'recompute')
      }
    }
  }
}
