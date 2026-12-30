// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { Board } from '@shared/protocol'
import { boardStageName } from '@shared/board/board-read'
import { useT } from '../../i18n'
import { RailMenu, type MenuPos } from '../sidebar/RailMenu'
import { NO_BOARD_FILTER, boardFilterCount, boardFilterOn, boardPickedStage } from './board-filter'
import { useBoardFilter, useBoardLayout, useNarrowBoard } from './board-layout'
import { BoardFilterMenu } from './BoardFilterMenu'
import { BoardHeadGlyph } from './BoardGlyphs'
import { BoardReviewCount } from './BoardReviewCount'
import { BoardStatusDropdown } from './BoardStatusDropdown'
import { BoardSearchButton } from './BoardSearch'
import { WindowOf } from '../lib/placement/WindowOf'
import { useBoard, useBoardHost } from './board-host'
import { BoardItemName, BoardItemSteps } from './item/BoardItemHead'

const below = (e: React.MouseEvent<HTMLElement>): MenuPos => {
  const r = e.currentTarget.getBoundingClientRect()
  return { x: r.right, y: r.bottom, fromKeyboard: e.detail === 0 }
}

const inUse = (board: Board | null | undefined): board is Board => !!board?.on && board.items.length > 0

function PickedStage({ board }: { board: Board }) {
  const t = useT()
  const narrow = useNarrowBoard(board)
  const filter = useBoardFilter(board)
  const stageId = boardPickedStage(filter)
  if (!boardFilterOn(filter)) return null
  return (
    <>
      {stageId && (
        <button className="bd-act on" data-tip={t('board.stage.all')} onClick={() => narrow({ stageId: null })}>
          {boardStageName(board, stageId)}
          <BoardHeadGlyph kind="x" />
        </button>
      )}
      <button className="bd-act" onClick={() => narrow(NO_BOARD_FILTER)}>
        {t('board.filter.clear')}
      </button>
    </>
  )
}

export function BoardTitle({ board }: { board: Board | null | undefined }) {
  const t = useT()
  const { columns, roomy } = useBoardLayout()
  const open = useBoard((s) => s.boardItemOpen)
  if (open !== null && !roomy && inUse(board)) return <BoardItemName itemNumber={open} />
  return (
    <div className="bd-headline">
      <span className="nm">{t('board.title')}</span>
      <WindowOf />
      {columns && inUse(board) && (
        <>
          <BoardStatusDropdown board={board} />
          <BoardReviewCount board={board} />
          <PickedStage board={board} />
        </>
      )}
    </div>
  )
}

const STEP_LEFT = 182

function SideScroll() {
  const t = useT()
  const { area } = useBoardLayout()
  const [at, setAt] = useState({ left: 0, room: 0 })
  useEffect(() => {
    if (!area || typeof ResizeObserver === 'undefined') return undefined
    const look = (): void => setAt({ left: area.scrollLeft, room: area.scrollWidth - area.clientWidth })
    const ro = new ResizeObserver(look)
    const watch = (): void => {
      ro.disconnect()
      for (const el of [area, ...area.children]) ro.observe(el)
    }
    const swapped = new MutationObserver(watch)
    swapped.observe(area, { childList: true })
    watch()
    area.addEventListener('scroll', look, { passive: true })
    return () => {
      ro.disconnect()
      swapped.disconnect()
      area.removeEventListener('scroll', look)
    }
  }, [area])
  if (!area || at.room < 2) return null
  const go = (dir: 1 | -1) => () => area.scrollBy({ left: dir * Math.max(STEP_LEFT, area.clientWidth - STEP_LEFT), behavior: 'smooth' })
  const [earlier, later] = [t('board.stage.earlier'), t('board.stage.later')]
  return (
    <>
      <button className="ico-btn bd-ib" aria-label={earlier} data-tip={earlier} disabled={at.left < 1} onClick={go(-1)}>
        <BoardHeadGlyph kind="back" />
      </button>
      <button className="ico-btn bd-ib" aria-label={later} data-tip={later} disabled={at.left >= at.room - 1} onClick={go(1)}>
        <BoardHeadGlyph kind="next" />
      </button>
    </>
  )
}

function MoreMenu({ pos, inside, onClose }: { pos: MenuPos; inside: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  const t = useT()
  const host = useBoardHost()
  const run = (then: () => void) => () => {
    onClose()
    then()
  }
  return (
    <RailMenu pos={pos} onClose={onClose} beside alsoInside={[inside]} className="ctx-menu bd-menu">
      <button onClick={run(() => host.openSettings())}>{t('board.menu.stagesTypes')}</button>
      <div className="rail-div" />
      <button onClick={run(() => host.store.getState().setBoardForm({ kind: 'off' }))}>{t('board.menu.turnOff')}</button>
    </RailMenu>
  )
}

function FilterButton({ board }: { board: Board }) {
  const t = useT()
  const ref = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<MenuPos | null>(null)
  const count = boardFilterCount(useBoardFilter(board))
  const name = count ? t('board.head.filterOn', { count }) : t('board.head.filter')
  return (
    <>
      <button ref={ref} className={`ico-btn bd-ib${count ? ' on' : ''}`} aria-label={name} data-tip={name} aria-haspopup="menu" aria-expanded={pos !== null} onClick={(e) => setPos(pos ? null : below(e))}>
        <BoardHeadGlyph kind="filter" />
      </button>
      {pos && <BoardFilterMenu board={board} pos={pos} inside={ref} onClose={() => setPos(null)} />}
    </>
  )
}

export function BoardActions({ board }: { board: Board | null | undefined }) {
  const t = useT()
  const { columns, roomy } = useBoardLayout()
  const open = useBoard((s) => s.boardItemOpen)
  const ref = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<MenuPos | null>(null)
  if (!board?.on) return null
  if (open !== null && !roomy) return <BoardItemSteps board={board} itemNumber={open} />
  const name = t('board.head.more')
  return (
    <>
      {inUse(board) && (
        <>
          {columns && <SideScroll />}
          <BoardSearchButton board={board} />
          <FilterButton board={board} />
        </>
      )}
      <button ref={ref} className="ico-btn bd-ib" aria-label={name} data-tip={name} aria-haspopup="menu" aria-expanded={pos !== null} onClick={(e) => setPos(pos ? null : below(e))}>
        <BoardHeadGlyph kind="more" />
      </button>
      {pos && <MoreMenu pos={pos} inside={ref} onClose={() => setPos(null)} />}
    </>
  )
}
