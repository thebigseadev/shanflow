// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { useT } from '../../i18n'
import { focusFindField, useFindTarget } from '../../shortcuts/findTargets'
import { keyTip } from '../lib/chords'
import { FilterField } from '../lib/FilterField'
import { isComposing } from '../lib/keyboard'
import { onEscape } from '../lib/overlay/escape'
import { boardFilterHasText } from './board-filter'
import { BoardHeadGlyph } from './BoardGlyphs'
import { useBoard } from './board-host'

const focusFirstCard = (e: KeyboardEvent): void => {
  if (isComposing(e)) return
  e.preventDefault()
  document.querySelector<HTMLElement>('.bd-area .bd-card')?.focus()
}

function holdsFocus(beside: HTMLElement | null): boolean {
  const panel = beside?.closest('.board-panel')
  return !panel || panel.contains(document.activeElement)
}

export function BoardTitleFilter({ beside }: { beside: RefObject<HTMLElement | null> }) {
  const t = useT()
  const query = useBoard((s) => s.boardFilter.query)
  const hasText = useBoard((s) => boardFilterHasText(s.boardFilter))
  const setBoardFilter = useBoard((s) => s.setBoardFilter)
  const [opened, setOpened] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const open = (): void => {
    flushSync(() => setOpened(true))
    focusFindField(input.current)
  }
  const close = (): void => {
    flushSync(() => {
      setBoardFilter({ query: '' })
      setOpened(false)
    })
    button.current?.focus()
  }
  const leave = (): void => {
    if (!document.hasFocus()) return
    setOpened(false)
    if (!hasText) setBoardFilter({ query: '' })
  }
  useFindTarget({ holds: () => holdsFocus(beside.current), isOpen: () => false, open, next: () => {}, prev: () => {} })
  const name = t('board.head.byTitle')
  if (!opened && !hasText)
    return (
      <button ref={button} className="ico-btn bd-ib" aria-label={name} data-tip={name} {...keyTip('find')} onClick={open}>
        <BoardHeadGlyph kind="find" />
      </button>
    )
  return (
    <FilterField
      icon
      ref={input}
      className="bd-find"
      aria-label={name}
      placeholder={t('board.head.byTitleHint')}
      value={query}
      onChange={(e) => setBoardFilter({ query: e.target.value })}
      onClear={close}
      onBlur={leave}
      onKeyDown={(e) => (e.key === 'ArrowDown' ? focusFirstCard(e) : onEscape(close)(e))}
    />
  )
}
