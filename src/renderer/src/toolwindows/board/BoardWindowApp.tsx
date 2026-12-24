// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useMemo } from 'react'
import type { ToolScope } from '@shared/protocol'
import { ToolWindowFrame } from '../ToolWindowFrame'
import { pressed } from '../toolKeys'
import { useToolPush } from '../toolPush'
import { useT } from '../../i18n'
import { openFocusedFind } from '../../shortcuts/findTargets'
import { BoardHostProvider } from '../../components/board/board-host'
import { BoardBody, boardHead, useBoardItemSlide } from '../../components/board/BoardBody'
import { useLocalListSplit } from '../../components/lib/placement/ListLayout'
import { BoardOff } from '../../components/board/BoardOff'
import { applyBoardPush, rereadSessionsOnFocus, useBoardWindow } from './boardWindowState'
import { windowBoardHost } from './windowBoardHost'
import './board-window.css'

export function BoardWindowApp({ scope }: { scope: ToolScope | null }): React.JSX.Element {
  const t = useT()
  useToolPush(applyBoardPush)
  const projectId = useBoardWindow((s) => s.projectId)
  const projectName = useBoardWindow((s) => s.projectName)
  const board = useBoardWindow((s) => s.board)
  const itemNumber = useBoardWindow((s) => s.boardItemOpen)
  const host = useMemo(() => windowBoardHost(projectId), [projectId])
  const on = !!board?.on
  const { stop, probe } = useLocalListSplit('board', on && itemNumber !== null, { itemKey: itemNumber })
  const lt = useBoardItemSlide(board, on ? itemNumber : null, stop)
  const head = boardHead(board, itemNumber, !stop.beside && !lt.cover)
  useEffect(rereadSessionsOnFocus, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!e.defaultPrevented && pressed('find', e) && openFocusedFind()) e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    document.title = projectName ? t('board.windowTitle', { project: projectName }) : t('board.title')
  }, [t, projectName])

  return (
    <BoardHostProvider value={host}>
      <ToolWindowFrame
        tool="board"
        scope={scope}
        offered={['float', 'dock', 'full']}
        title={head.title}
        actions={head.actions}
        lead={lt.toggle}
      >
        <div className="bd-root">{board && (on ? <BoardBody board={board} guess="columns" stop={stop} slide={lt.slide} /> : <BoardOff />)}</div>
        {probe}
      </ToolWindowFrame>
    </BoardHostProvider>
  )
}
