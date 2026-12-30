// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardService } from '../../board/board-service'

export interface BoardCore extends Pick<BoardService, 'get' | 'isOn' | 'history' | 'images' | 'apply'> {
  opensFile(projectId: string, sessionId: string, path: string): boolean
  shownSessionId(): string | null
  open(projectId: string, itemNumber?: number): void
}

export class BoardCoreRef {
  public current: BoardCore | undefined
}
