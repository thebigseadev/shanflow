// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { workRunning } from '../../windows/crash-message'
import { failedPage } from '../../windows/failed-page'
import { getMainWindow, markRendererReady } from '../../windows/main-window'
import type { HandlerContext, HandlersFor } from '../handler-context'

export function lifecycleHandlers(_ctx: HandlerContext): HandlersFor<'rendererReady' | 'windowFailed'> {
  return {
    rendererReady: (page) => markRendererReady(page),
    windowFailed: (page, sender) => {
      if (sender === getMainWindow()?.webContents) failedPage.report(page)
      return { working: workRunning() }
    }
  }
}
