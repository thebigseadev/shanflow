// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { shell } from 'electron'
import { sessionRoot, type BoardAnswerImage, type BoardCommand, type BoardNamed, type BoardOutputFound, type BoardTarget } from '@shared/protocol'
import { BOARD_USER } from '@shared/board/board-defaults'
import { boardItemByNumber } from '@shared/board/board-read'
import { underAllowedRoot } from '../../allowed-root'
import { findBoardNames, findBoardOutputs, type BoardOutputPlaces } from '../../board/board-output-check'
import { findPath } from '../../file-viewer/resolve-paths'
import { openBoardInWindow } from '../../windows/board-window'
import type { HandlerContext, HandlersFor } from '../handler-context'

function boardPlaces(ctx: HandlerContext, projectId: string): BoardOutputPlaces | undefined {
  const project = ctx.projectStore.getProject(projectId)
  return (
    project && {
      projectFolder: project.path,
      sessionFolder: (sessionId) => {
        const session = ctx.sessionStore.getSession(sessionId)
        return session && sessionRoot(session)
      },
      findPath,
      isInside: (path, folder) => underAllowedRoot(path, [folder]),
      git: ctx.changes
    }
  )
}

async function boardOutputs(ctx: HandlerContext, projectId: string, itemNumber: number): Promise<BoardOutputFound[]> {
  const places = boardPlaces(ctx, projectId)
  const item = places && boardItemByNumber(ctx.board.get(projectId), itemNumber)
  return item ? findBoardOutputs(item, places) : []
}

async function boardNamed(ctx: HandlerContext, projectId: string, words: string[]): Promise<BoardNamed[]> {
  const places = boardPlaces(ctx, projectId)
  return places ? findBoardNames(words, places) : []
}

export function boardHandlers(
  ctx: HandlerContext
): HandlersFor<'boardGet' | 'boardHistory' | 'boardApply' | 'boardImages' | 'boardOutputs' | 'boardNamed' | 'showBoardOutput' | 'openBoardInWindow'> {
  const found = (projectId: string, itemNumber: number): Promise<BoardOutputFound[]> => boardOutputs(ctx, projectId, itemNumber).catch(() => [])
  return {
    boardGet: (projectId: string) => ctx.board.get(projectId),
    boardHistory: (projectId: string, itemId: string, limit?: number) => ctx.board.history(projectId, itemId, limit),
    boardApply: (projectId: string, command: BoardCommand, images?: BoardAnswerImage[]) => ctx.board.apply(BOARD_USER, projectId, command, images),
    boardImages: (projectId: string, itemNumber: number) => ctx.board.images(projectId, itemNumber),
    boardOutputs: found,
    boardNamed: (projectId: string, words: string[]) => boardNamed(ctx, projectId, words).catch(() => []),
    showBoardOutput: async (projectId: string, itemNumber: number, output: number) => {
      const path = (await found(projectId, itemNumber)).find(({ n }) => n === output)?.path
      if (path) shell.showItemInFolder(path)
    },
    openBoardInWindow: (projectId: string, target: BoardTarget) => openBoardInWindow(ctx.toolWindows, projectId, target, 'focus')
  }
}
