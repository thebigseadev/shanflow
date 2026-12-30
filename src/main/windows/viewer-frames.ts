// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BrowserWindow, BrowserWindowConstructorOptions } from 'electron'
import type { ViewerWindow } from '@shared/protocol'
import type { ToolWindowFrameStore } from '../ports'
import { openingFrame } from './opening-frame'
import { TOOL_WINDOW_MIN } from './tool-window-size'

let frames: ToolWindowFrameStore

export function wireViewerFrames(store: ToolWindowFrameStore): void {
  frames = store
}

export function viewerFrame(tool: ViewerWindow, first: { width: number; height: number }): BrowserWindowConstructorOptions {
  return {
    ...openingFrame({ ...first, savedFrame: frames.frameOf(tool) }),
    minWidth: TOOL_WINDOW_MIN.width,
    minHeight: TOOL_WINDOW_MIN.height
  }
}

export function keepViewerFrame(tool: ViewerWindow, win: BrowserWindow): void {
  let frame = win.getBounds()
  const note = (): void => void (frame = win.getBounds())
  win.on('resize', note)
  win.on('move', note)
  win.on('closed', () => frames.saveFrame(tool, frame))
}
