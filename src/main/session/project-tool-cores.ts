// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'
import type { SessionMapUse } from '../ports'
import { BoardCoreRef } from './board/board-core'
import { hasAdvice } from './messaging/session-list'
import { SessionMapCoreRef } from './session-map/session-map-core'

export type { BoardCore } from './board/board-core'
export type { SessionMapCore } from './session-map/session-map-core'

export class ProjectToolCores {
  public readonly board = new BoardCoreRef()
  public readonly sessionMap = new SessionMapCoreRef()

  public readonly boardOn = (projectId: string): boolean => this.board.current?.isOn(projectId) === true
  public readonly sessionMapFor = (session: Session): SessionMapUse | undefined => {
    const core = this.sessionMap.current
    if (!core?.isOn(session.projectId)) return undefined
    return hasAdvice(core.get(session.projectId), session) ? 'advised' : 'tools'
  }
}
