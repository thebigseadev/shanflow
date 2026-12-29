// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useT } from '../../../i18n'
import { useEscape } from '../overlay/escape'
import { ListEdge } from './ListLayout'
import { peekWidth, roomFor, slideBox, stepColumn, stepRows, watchArea } from './slideGeometry'
import { setListView, useListView } from './listView'
import type { ListWidth } from './listRange'

export interface SlideList {
  items: string
  current: string
  body: () => ReactNode
  width: ListWidth
  afterPick?: (() => void) | undefined
}

interface Props {
  list: SlideList
  itemKey: unknown
  beside?: boolean | undefined
  onColumn?: (() => void) | undefined
}

type Open = { how: 'click' | 'hover' | 'key'; start: 0 | 1 | -1 }

export const LIST_TOGGLE_OPEN = 'switcher-open'
const HOVER_IN_MS = 200
const HOVER_OUT_MS = 300
const LEAVE_MS = 120
const WARM_MS = 400
const MENU = '.rail-menu, .pi-menu, .stop-pop, [role="menu"], .exit-scrim, [role="alertdialog"]'
const TYPING = 'input, textarea, [contenteditable]:not([contenteditable="false"])'
const LINES = 'M2.5 4h11M2.5 8h6M2.5 12h6'
const AWAY = 'M13.5 7.5 11 10l2.5 2.5'
const BACK = 'M11 7.5l2.5 2.5-2.5 2.5'

const CLICK: Open = { how: 'click', start: 0 }
const hush = { current: false }
const HOVER: Open = { how: 'hover', start: 0 }

export function useListToggle({ list, itemKey, beside = false, onColumn }: Props): { toggle: ReactNode; slide: ReactNode; cover: boolean } {
  const tool = list.width.tool
  const [peek, setPeek] = useState<Open | null>(null)
  const [gone, setGone] = useState<Open | null>(null)
  const holds = itemKey != null && !beside && !onColumn
  const view = useListView(tool, holds, itemKey) && holds
  const [still, setStill] = useState(view)
  const [btn, setBtn] = useState<HTMLButtonElement | null>(null)
  const slide = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const leave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [warm, setWarm] = useState(false)
  const cool = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const open = view ? CLICK : peek
  const shown = beside || (open != null && !onColumn)
  const t = useT()
  const says = shown ? t('chrome.listToggle.hide') : t('chrome.listToggle.show')

  const later = (ms: number, then: () => void): void => {
    clearTimeout(timer.current)
    timer.current = setTimeout(then, ms)
  }
  const openPeek = (next: Open): void => {
    clearTimeout(timer.current)
    clearTimeout(leave.current)
    setGone(null)
    setPeek(next)
  }
  const close = (refocus = false, warmUp = false): void => {
    clearTimeout(timer.current)
    clearTimeout(cool.current)
    setWarm(warmUp)
    if (warmUp) cool.current = setTimeout(() => setWarm(false), WARM_MS)
    if (!open) return
    clearTimeout(leave.current)
    setGone(open)
    setStill(false)
    if (view) setListView(tool, false)
    else setPeek(null)
    leave.current = setTimeout(() => setGone(null), LEAVE_MS)
    if (refocus) btn?.focus()
  }
  useEffect(() => () => [timer, leave, cool].forEach((r) => clearTimeout(r.current)), [])
  const lastKey = useRef(itemKey)
  useEffect(() => {
    if (lastKey.current === itemKey) return
    lastKey.current = itemKey
    close()
  }, [itemKey])
  useEffect(() => setPeek(null), [beside, onColumn != null])

  useEffect(() => {
    if (!btn) return undefined
    const onKey = (e: Event): void => {
      const dir = (e as CustomEvent<1 | -1>).detail
      if (beside) stepColumn(btn, list, dir)
      else if (slide.current) stepRows(slide.current, list.items, dir)
      else openPeek({ how: 'key', start: dir })
    }
    btn.addEventListener(LIST_TOGGLE_OPEN, onKey)
    return () => btn.removeEventListener(LIST_TOGGLE_OPEN, onKey)
  }, [btn, beside, list])

  const tryHide = (): void => {
    if (document.body.classList.contains('edge-dragging')) later(HOVER_OUT_MS, tryHide)
    else if (!document.querySelector(MENU)) close(false, true)
  }
  const hoverOut = (): void => {
    if (peek?.how === 'hover') later(HOVER_OUT_MS, tryHide)
  }
  const toggle = (
    <button
      ref={setBtn}
      className={`ih-btn lt-btn${open ? ' on' : ''}`}
      data-list-toggle=""
      aria-expanded={shown}
      data-tip={open ? undefined : says}
      aria-label={says}
      onClick={(e) => {
        clearTimeout(timer.current)
        if (onColumn) {
          setPeek(null)
          if (beside) hushUntilAway(e.clientX, e.clientY)
          return onColumn()
        }
        if (view) return close()
        clearTimeout(leave.current)
        setGone(null)
        setPeek(null)
        setStill(false)
        setListView(tool, true, itemKey)
      }}
      onPointerEnter={() => {
        if (beside || view || hush.current) return
        if (peek) clearTimeout(timer.current)
        else if (warm) openPeek(HOVER)
        else later(HOVER_IN_MS, () => openPeek(HOVER))
      }}
      onPointerLeave={() => {
        hush.current = false
        if (peek) hoverOut()
        else clearTimeout(timer.current)
      }}
    >
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d={LINES + (shown ? AWAY : BACK)} />
      </svg>
    </button>
  )
  const showing = open ?? gone
  return {
    toggle,
    cover: view,
    slide: showing && (
      <Slide
        slideRef={slide}
        anchor={btn}
        list={list}
        open={showing}
        cover={showing.how === 'click'}
        leaving={!open}
        still={still}
        warm={warm}
        onClose={close}
        onEnter={() => (open ? clearTimeout(timer.current) : warm && openPeek(HOVER))}
        onLeave={hoverOut}
      />
    ),
  }
}

function hushUntilAway(x: number, y: number): void {
  hush.current = true
  const away = (e: PointerEvent): void => {
    if (Math.hypot(e.clientX - x, e.clientY - y) < 24) return
    hush.current = false
    window.removeEventListener('pointermove', away)
  }
  window.addEventListener('pointermove', away)
}

const inMenu = (t: EventTarget | null): boolean => t instanceof Element && t.closest(MENU) != null

interface SlideProps {
  slideRef: RefObject<HTMLDivElement | null>
  anchor: HTMLButtonElement | null
  list: SlideList
  open: Open
  cover: boolean
  leaving: boolean
  still: boolean
  warm: boolean
  onClose: (refocus?: boolean) => void
  onEnter: () => void
  onLeave: () => void
}

function Slide({ slideRef, anchor, list, open, cover, leaving, still, warm, onClose, onEnter, onLeave }: SlideProps): React.JSX.Element {
  const clip = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<ReturnType<typeof slideBox> | undefined>(undefined)
  const [entered, setEntered] = useState(still)
  const t = useT()

  useLayoutEffect(() => {
    const el = clip.current!
    const place = (): void => setBox(slideBox(el, anchor))
    place()
    return watchArea(anchor, place)
  }, [anchor, cover])
  useLayoutEffect(() => {
    if (box === undefined || entered) return
    slideRef.current!.getBoundingClientRect()
    setEntered(true)
  }, [box])
  useLayoutEffect(() => {
    const el = slideRef.current!
    if (open.how === 'hover' || still) return undefined
    const focusRow = (): boolean => {
      const items = [...el.querySelectorAll<HTMLElement>(list.items)]
      const cur = Math.max(0, items.findIndex((r) => r.matches(list.current)))
      items[(cur + open.start + items.length) % items.length]?.focus()
      return items.length > 0
    }
    if (focusRow()) return undefined
    const mo = new MutationObserver(() => focusRow() && mo.disconnect())
    mo.observe(el, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [open.how])

  useEscape(!leaving, () => {
    if (document.querySelector(MENU)) return false
    onClose(slideRef.current!.contains(document.activeElement))
    return true
  })

  useEffect(() => {
    if (cover) return undefined
    const down = (e: PointerEvent): void => {
      const t = e.target as Node
      if (!slideRef.current?.contains(t) && !anchor?.contains(t) && !inMenu(t)) onClose()
    }
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
  }, [slideRef, anchor, cover, onClose])

  return (
    <div ref={clip} className="lt-clip" style={box ?? undefined}>
      <div
        ref={slideRef}
        className={`lt-slide${entered && !leaving ? ' in' : ''}${cover ? ' cover' : ''}${still ? ' still' : ''}${leaving ? ' leaving' : ''}${warm ? ' warm' : ''}`}
        role="region"
        aria-label={t('chrome.listToggle.list')}
        style={{ width: !box || cover ? '100%' : peekWidth(box.width), '--lt-list-w': list.width.css } as React.CSSProperties}
        onPointerEnter={onEnter}
        onPointerLeave={onLeave}
        onClick={(e) => {
          if (inMenu(e.target) || !(e.target as Element).closest(list.items)) return
          onClose()
          if (list.afterPick) requestAnimationFrame(list.afterPick)
        }}
        onKeyDownCapture={(e) => {
          if (e.altKey || inMenu(e.target) || (e.target as Element).closest(TYPING)) return
          const tab = e.key === 'Tab' && e.ctrlKey
          if (!(tab || e.key === 'ArrowDown' || e.key === 'ArrowUp')) return
          e.preventDefault()
          e.stopPropagation()
          const dir = e.key === 'ArrowUp' || (tab && e.shiftKey) ? -1 : 1
          stepRows(slideRef.current!, tab ? list.items : `${list.items}, .dir-row, button.bd-ghead`, dir)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.target as Element).matches(list.items)) {
            onClose()
            if (list.afterPick) requestAnimationFrame(list.afterPick)
            return
          }
          if (e.key !== 'Escape' || e.defaultPrevented || inMenu(e.target) || slideRef.current!.querySelector(MENU)) return
          e.preventDefault()
          e.stopPropagation()
          onClose(true)
        }}
      >
        <div className="lt-scroll">{list.body()}</div>
        {!cover && <ListEdge list={list.width} box={() => slideRef.current} room={() => roomFor(anchor)} />}
      </div>
    </div>
  )
}
