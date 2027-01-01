// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ToolWindowTool } from '@shared/protocol'
import type { ToolWindowFrame, ToolWindowFrameStore } from '../ports'
import { SAVED_VALUE, type SavedValues } from '../ports/saved-values'
import { savedValue } from './saved-value'

type Frames = Partial<Record<ToolWindowTool, ToolWindowFrame>>

export class SavedToolWindowFrames implements ToolWindowFrameStore {
  private readonly frames: Frames

  public constructor(private readonly values: SavedValues) {
    this.frames = { ...(savedValue(values, SAVED_VALUE.toolWindowFrames) as Frames | undefined) }
  }

  public frameOf(tool: ToolWindowTool): ToolWindowFrame | undefined {
    return this.frames[tool]
  }

  public saveFrame(tool: ToolWindowTool, frame: ToolWindowFrame): void {
    const { x, y, width, height } = frame
    this.frames[tool] = { x, y, width, height }
    this.values.set(SAVED_VALUE.toolWindowFrames, this.frames)
  }
}
