// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { useStore } from '../../../store'
import { sessionById } from '../../../store/session-index'
import { openBoardAtItem, projectBoard } from '../../composer/board-ref-store'
import { BoardRefContext } from '../prose/BoardRefLink'
import { showBoardTopic } from './BoardTopicChip'

export function BoardRefs({ sessionId, children }: { sessionId: string; children: ReactNode }) {
  const board = useStore((s) => projectBoard(s, sessionById(s.sessions, sessionId)?.projectId))
  return <BoardRefContext.Provider value={{ board, openItem: openBoardAtItem, openTopic: showBoardTopic }}>{children}</BoardRefContext.Provider>
}
