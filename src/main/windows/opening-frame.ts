// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { screen, type Rectangle } from 'electron'
import type { ToolWindowFrame } from '../ports'
import { getMainWindow } from './main-window'

const FIRST_OPEN_OFFSET = 48

function intersects(a: Rectangle, b: Rectangle): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

export function openingFrame(request: { width: number; height: number; savedFrame?: ToolWindowFrame | undefined }): Partial<Rectangle> {
  const saved = request.savedFrame
  if (saved && screen.getAllDisplays().some((d) => intersects(d.workArea, saved))) return saved
  const main = getMainWindow()
  if (!main || main.isDestroyed()) return { width: request.width, height: request.height }
  const from = main.getBounds()
  const area = screen.getDisplayMatching(from).workArea
  const width = Math.min(request.width, area.width)
  const height = Math.min(request.height, area.height)
  return {
    x: Math.min(from.x + FIRST_OPEN_OFFSET, area.x + area.width - width),
    y: Math.min(from.y + FIRST_OPEN_OFFSET, area.y + area.height - height),
    width,
    height
  }
}
