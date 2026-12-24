// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, useRef, useState } from 'react'
import type { Board } from '@shared/protocol'
import { boardItemByNumber, boardTopicCount } from '@shared/board/board-read'
import { layoutRect } from '../../fontScale'
import type { MenuPos } from '../sidebar/RailMenu'
import { boardShapeFor, type BoardShape } from './board-cards'
import { boardFilterTopic } from './board-filter'
import { boardShown } from './board-rows'
import { onBoardAreaKey, onBoardCardKey } from './board-keys'
import { BoardCardMenu } from './BoardCardMenu'
import { BoardDoneList } from './BoardDoneList'
import { BoardDragGhost } from './BoardDragGhost'
import { BoardRows } from './BoardRows'
import { BoardColumns, BoardList } from './BoardStages'
import { useBoardDrag } from './useBoardDrag'
import { useBoard, useBoardHost } from './board-host'
import { useCardMotion } from './useCardMotion'
import { FADE_OTHER_TOPICS } from './board-topic-rest'
import { useT } from '../../i18n'

function useBoardShape(ref: React.RefObject<HTMLElement | null>, guess: BoardShape): BoardShape {
  const [shape, setShape] = useState(guess)
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = (): void => {
      const w = layoutRect(el).width
      if (w > 0) setShape(boardShapeFor(w))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return shape
}

const cardOf = (e: React.SyntheticEvent): HTMLElement | null => (e.target as Element).closest<HTMLElement>('.bd-card[data-n]')

function StagesView({ board, shape }: { board: Board; shape: BoardShape }) {
  const t = useT()
  const host = useBoardHost()
  const shown = boardShown(board, shape, useBoard((s) => s.boardFilter))
  const { topic, groups, rows, finished, bare } = shown
  const drag = useBoardDrag(board, shape, rows !== null)
  const held = rows && drag.dragging !== null && boardItemByNumber(board, drag.dragging)
  if (bare)
    return (
      <div className="bd-bare" role="status">
        {t(topic && !boardTopicCount(board, topic.id).total ? 'board.empty.none' : 'board.filter.noMatches')}
      </div>
    )
  const Shape = shape === 'columns' ? BoardColumns : BoardList
  const keyRows = rows ? rows.filter((r) => !r.folded).map((r) => r.groups) : [groups]
  return (
    <div className="bd-stages" onKeyDown={(e) => onBoardCardKey(e, { surface: host.store.getState(), board, rows: keyRows, finished: finished ?? [], shape })}>
      {rows ? <BoardRows board={board} shown={shown} rows={rows} drag={drag} /> : <Shape board={board} shown={shown} drag={drag} />}
      {held && <BoardDragGhost board={board} item={held} drag={drag} />}
    </div>
  )
}

export function BoardArea({ board, guess = 'list' }: { board: Board; guess?: BoardShape }) {
  const ref = useRef<HTMLDivElement>(null)
  const shape = useBoardShape(ref, guess)
  const view = useBoard((s) => s.boardView)
  const host = useBoardHost()
  const openBoardItem = useBoard((s) => s.openBoardItem)
  const [menu, setMenu] = useState<{ itemNumber: number; pos: MenuPos } | null>(null)
  const menuItem = menu && boardItemByNumber(board, menu.itemNumber)
  const topicId = useBoard((s) => boardFilterTopic(board, s.boardFilter)?.id)
  const query = useBoard((s) => s.boardFilter.query)
  useCardMotion(ref, board.items)
  useLayoutEffect(() => {
    ref.current!.scrollTop = 0
    ref.current!.scrollLeft = 0
  }, [topicId, query])
  return (
    <div
      ref={ref}
      className={`bd-area ${shape}`}
      onClick={(e) => {
        const card = cardOf(e)
        if (card) openBoardItem(Number(card.dataset['n']))
      }}
      onKeyDown={(e) => onBoardAreaKey(e, host.store.getState(), view === 'done', (itemNumber, pos) => setMenu({ itemNumber, pos }))}
      {...FADE_OTHER_TOPICS}
      onContextMenu={(e) => {
        const card = cardOf(e)
        if (!card) return
        e.preventDefault()
        setMenu({ itemNumber: Number(card.dataset['n']), pos: { x: e.clientX, y: e.clientY } })
      }}
    >
      {view === 'done' ? <BoardDoneList board={board} /> : <StagesView board={board} shape={shape} />}
      {menuItem && <BoardCardMenu board={board} item={menuItem} pos={menu.pos} onClose={() => setMenu(null)} />}
    </div>
  )
}
