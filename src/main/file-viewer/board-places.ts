// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionRoot } from '@shared/protocol'
import { underAllowedRoot } from '../allowed-root'
import { findPath } from './resolve-paths'
import type { ProjectStore, SessionStore } from '../ports'
import { opensOnBoard, type BoardFilePlaces } from '../board/board-output-check'

export interface BoardStores {
  readonly projectStore: Pick<ProjectStore, 'getProject'>
  readonly sessionStore: Pick<SessionStore, 'getSession'>
}

export function boardFilePlaces({ projectStore, sessionStore }: BoardStores, projectId: string): BoardFilePlaces | undefined {
  const project = projectStore.getProject(projectId)
  return (
    project && {
      projectFolder: project.path,
      sessionFolder: (sessionId) => {
        const session = sessionStore.getSession(sessionId)
        return session && sessionRoot(session)
      },
      findPath,
      isInside: (path, folder) => underAllowedRoot(path, [folder])
    }
  )
}

export const boardFileOpener =
  (stores: BoardStores) =>
  (projectId: string, sessionId: string, path: string): boolean => {
    const places = boardFilePlaces(stores, projectId)
    return !!places && opensOnBoard(places, sessionId, path)
  }
