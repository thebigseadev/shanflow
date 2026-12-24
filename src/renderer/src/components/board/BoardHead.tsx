// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState } from 'react'
import type { Board } from '@shared/protocol'
import { boardItemsWaitingForUser } from '@shared/board/board-read'
import { useT } from '../../i18n'
import type { MenuPos } from '../sidebar/RailMenu'
import { RailMenu } from '../sidebar/RailMenu'
import { boardFilterCount } from './board-filter'
import { BoardFilterMenu } from './BoardFilterMenu'
import { BoardHeadGlyph } from './BoardGlyphs'
import { BoardTitleFilter } from './BoardTitleFilter'
import { useBoard, useBoardHost } from './board-host'

const below = (e: React.MouseEvent<HTMLElement>): MenuPos => {
  const r = e.currentTarget.getBoundingClientRect()
  return { x: r.right, y: r.bottom, fromKeyboard: e.detail === 0 }
}

export function BoardTitle({ board }: { board: Board | undefined }) {
  const t = useT()
  const review = useBoard((s) => s.boardFilter.review)
  const setBoardFilter = useBoard((s) => s.setBoardFilter)
  const count = board ? boardItemsWaitingForUser(board).length : 0
  return (
    <>
      <span className="nm">{t('board.title')}</span>
      {count > 0 && (
        <button className={`bd-rev${review ? ' on' : ''}`} aria-pressed={review} data-tip={t('board.head.reviewChip')} onClick={() => setBoardFilter({ review: !review })}>
          <span className="bd-ring" />
          {count}
          <span className="w">{t('board.head.toReview')}</span>
        </button>
      )}
    </>
  )
}

function MoreMenu({ pos, inside, onClose }: { pos: MenuPos; inside: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  const t = useT()
  const host = useBoardHost()
  const s = host.store.getState
  const run = (then: () => void) => () => {
    onClose()
    then()
  }
  return (
    <RailMenu pos={pos} onClose={onClose} beside alsoInside={[inside]} className="ctx-menu bd-menu">
      <button onClick={run(() => host.openSettings())}>{t('board.menu.stagesTypes')}</button>
      <button onClick={run(() => s().setBoardView('done'))}>{t('board.menu.doneList')}</button>
      <div className="rail-div" />
      <button onClick={run(() => s().setBoardForm({ kind: 'off' }))}>{t('board.menu.turnOff')}</button>
    </RailMenu>
  )
}

type HeadMenu = { kind: 'filter' | 'more'; pos: MenuPos }

export function BoardActions({ board }: { board: Board }) {
  const t = useT()
  const [menu, setMenu] = useState<HeadMenu | null>(null)
  const filters = useBoard((s) => boardFilterCount(board, s.boardFilter))
  const filterRef = useRef<HTMLButtonElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const open = (kind: HeadMenu['kind']) => (e: React.MouseEvent<HTMLButtonElement>) =>
    setMenu(menu?.kind === kind ? null : { kind, pos: below(e) })
  const filterName = filters ? t('board.head.filterOn', { count: filters }) : t('board.head.filter')
  return (
    <>
      <BoardTitleFilter beside={filterRef} />
      <button ref={filterRef} className={`ico-btn bd-ib${filters ? ' on' : ''}`} aria-label={filterName} data-tip={filterName} aria-haspopup="menu" aria-expanded={menu?.kind === 'filter'} onClick={open('filter')}>
        <BoardHeadGlyph kind="filter" />
        {filters > 0 && <span className="n">{filters}</span>}
      </button>
      <button ref={moreRef} className="ico-btn bd-ib" aria-label={t('board.head.more')} data-tip={t('board.head.more')} aria-haspopup="menu" aria-expanded={menu?.kind === 'more'} onClick={open('more')}>
        <BoardHeadGlyph kind="more" />
      </button>
      {menu?.kind === 'filter' && <BoardFilterMenu board={board} pos={menu.pos} inside={filterRef} onClose={() => setMenu(null)} />}
      {menu?.kind === 'more' && <MoreMenu pos={menu.pos} inside={moreRef} onClose={() => setMenu(null)} />}
    </>
  )
}
