// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { BoardStore } from '../ports/board-store'
import type { BoardCore } from '../session/board/board-core'
import type { SessionManager } from '../session/session-manager'
import { BoardService } from '../board/board-service'
import type { ShownSession } from '../windows/shown-session'
import { openBoardInWindow, pushToBoardWindow, type BoardWindowRegistry } from '../windows/board-window'

export interface BoardWiring {
  readonly board: BoardService
  readonly shownSession: ShownSession
}

export interface BoardWiringDeps {
  readonly store: BoardStore
  readonly opensFile: BoardCore['opensFile']
  emit(event: AgentEvent): void
  readonly shownSession: ShownSession
  readonly manager: Pick<SessionManager, 'connectBoard' | 'boardReviewEnded'>
  readonly toolWindows: BoardWindowRegistry
}

export function wireBoard({ store, opensFile, emit, shownSession, manager, toolWindows }: BoardWiringDeps): BoardWiring {
  const emitAndPush = (e: AgentEvent): void => {
    emit(e)
    pushToBoardWindow(toolWindows, e)
  }
  const board = new BoardService({ store, emit: emitAndPush, onReviewEnded: (...ended) => manager.boardReviewEnded(...ended) })
  manager.connectBoard({
    get: (projectId) => board.get(projectId),
    isOn: (projectId) => board.isOn(projectId),
    history: (projectId, itemId, limit) => board.history(projectId, itemId, limit),
    images: (projectId, itemNumber) => board.images(projectId, itemNumber),
    apply: (actor, projectId, command) => board.apply(actor, projectId, command),
    opensFile,
    shownSessionId: () => shownSession.get(),
    open: (projectId, itemNumber) => {
      if (!openBoardInWindow(toolWindows, projectId, itemNumber === undefined ? undefined : { itemNumber })) emit({ type: 'board.open', projectId, itemNumber })
    }
  })
  return { board, shownSession }
}
