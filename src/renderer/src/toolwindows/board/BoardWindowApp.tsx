// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useMemo } from 'react'
import type { ToolScope } from '@shared/protocol'
import { ToolWindowFrame } from '../ToolWindowFrame'
import { useToolFindKey } from '../toolKeys'
import { useToolPush } from '../toolPush'
import { useT } from '../../i18n'
import { BoardHostProvider } from '../../components/board/board-host'
import { BoardRoot } from '../../components/board/BoardBody'
import { BoardActions, BoardTitle } from '../../components/board/BoardHead'
import { BoardLayoutProvider } from '../../components/board/board-layout'
import { useBoardFrame } from '../../components/board/useBoardFrame'
import { useLocalListWidth } from '../../components/lib/placement/ListLayout'
import { applyBoardPush, rereadSessionsOnFocus, useBoardWindow } from './boardWindowState'
import { windowBoardHost } from './windowBoardHost'
import './board-window.css'

export function BoardWindowApp({ scope }: { scope: ToolScope | null }): React.JSX.Element {
  const t = useT()
  useToolPush(applyBoardPush)
  const projectId = useBoardWindow((s) => s.projectId)
  const projectName = useBoardWindow((s) => s.projectName)
  const board = useBoardWindow((s) => s.board)
  const host = useMemo(() => windowBoardHost(projectId), [projectId])
  const frame = useBoardFrame(host, board, useLocalListWidth('board'), true)
  useEffect(rereadSessionsOnFocus, [])
  useToolFindKey()
  useEffect(() => {
    document.title = projectName ? t('board.windowTitle', { project: projectName }) : t('board.title')
  }, [t, projectName])

  return (
    <BoardHostProvider value={host}>
      <BoardLayoutProvider value={frame.layout}>
        <ToolWindowFrame
          tool="board"
          scope={scope}
          offered={['float', 'dock', 'full']}
          title={<BoardTitle board={board} />}
          actions={<BoardActions board={board} />}
          lead={frame.lead}
        >
          <BoardRoot board={board} frame={frame} />
        </ToolWindowFrame>
      </BoardLayoutProvider>
    </BoardHostProvider>
  )
}
