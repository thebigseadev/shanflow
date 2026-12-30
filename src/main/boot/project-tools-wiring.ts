// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Ports } from '../ports'
import { boardFileOpener } from '../file-viewer/board-places'
import { wireBoard, type BoardWiring, type BoardWiringDeps } from './board-wiring'
import { wireSessionMap, type SessionMapWiringDeps } from './session-map-wiring'

type Shared = Omit<BoardWiringDeps & SessionMapWiringDeps, 'store' | 'opensFile' | 'sessions' | 'chat'>

export function wireProjectTools(ports: Ports, deps: Shared): BoardWiring & ReturnType<typeof wireSessionMap> {
  return {
    ...wireBoard({ ...deps, store: ports.boards!, opensFile: boardFileOpener(ports) }),
    ...wireSessionMap({ ...deps, store: ports.sessionMaps!, sessions: ports.sessionStore, chat: ports.chatStore })
  }
}
