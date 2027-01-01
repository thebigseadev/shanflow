// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState } from 'react'
import type { Board, BoardItem } from '@shared/protocol'
import { boardStageById } from '@shared/board/board-read'
import type { BoardFormAt } from '../../../store/slices/board-surface'
import { useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import { RailMenu, type MenuPos } from '../../sidebar/RailMenu'
import { formAt } from '../board-act'
import { BoardHeadGlyph } from '../BoardGlyphs'
import { BoardStageChoices } from '../BoardStageChoices'

const MENU_GAP = 4

interface OpenMenu {
  pos: MenuPos
  form: BoardFormAt
}

function menuUnder(button: HTMLElement, fromKeyboard: boolean): OpenMenu {
  const { right, bottom } = button.getBoundingClientRect()
  return { pos: { x: right, y: bottom + MENU_GAP, fromKeyboard }, form: formAt(button, true) }
}

export function BoardItemStage({ board, item }: { board: Board; item: BoardItem }) {
  const t = useT()
  const ref = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const { name, description } = boardStageById(board, item.stageId)!
  const cut = { 'data-tip': t('board-item.stage.in', { stage: name }), 'data-tip-cut': '' }
  const tip = item.closed || !description ? {} : { 'data-tip': description }
  const words = (
    <span className="bdi-inname" {...(item.closed || description ? {} : cut)}>
      {item.closed ? <span>{t('board-item.stage.closed')}</span> : richT(t, 'board-item.stage.in', { stage: <span>{name}</span> })}
    </span>
  )
  if (item.hold && !item.closed)
    return (
      <span className="bdi-instage" {...tip}>
        {words}
      </span>
    )
  const close = (): void => setMenu(null)
  const picked = (): void => {
    close()
    ref.current!.focus()
  }
  return (
    <>
      <button
        ref={ref}
        className="bd-act bdi-instage"
        aria-label={item.closed ? t('board-item.stage.changeClosed') : t('board-item.stage.change', { stage: name })}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        onClick={(e) => setMenu(menu ? null : menuUnder(e.currentTarget, e.detail === 0))}
        {...tip}
      >
        {words}
        <BoardHeadGlyph kind="chevron" />
      </button>
      {menu && (
        <RailMenu pos={menu.pos} beside onClose={close} alsoInside={[ref]} className="ctx-menu bd-menu">
          <BoardStageChoices board={board} item={item} at={menu.form} onClose={picked} />
        </RailMenu>
      )}
    </>
  )
}
