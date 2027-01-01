// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { boardItemByNumber } from '@shared/board/board-read'
import { useStore } from '../../../store'
import { sessionById } from '../../../store/session-index'
import { BoardStatusMark } from '../../board/marks/BoardStatusMark'
import { boardRefLook } from '../../composer/board-ref'
import { boardHolderLive, openBoardAtItem, projectBoard } from '../../composer/board-ref-store'
import { activateProps } from '../../lib/activate'
import { useThreadSession } from '../thread-scope'

export function BoardRefBox({ number, title }: { number: number; title: string }) {
  const sid = useThreadSession()
  const board = useStore((s) => projectBoard(s, sessionById(s.sessions, sid)?.projectId))
  const item = board && boardItemByNumber(board, number)
  const live = useStore((s) => !!item && boardHolderLive(s, item))
  const look = board && item ? boardRefLook(board, item, live) : null
  return (
    <span className="bref" {...activateProps(() => openBoardAtItem(number), 'button')} data-tip={look?.tip}>
      {look?.mark && <BoardStatusMark mark={look.mark} live={live} />}
      <span className="num">#{number}</span>
      <span className="t">{title}</span>
    </span>
  )
}
