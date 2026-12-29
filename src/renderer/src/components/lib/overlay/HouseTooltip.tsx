// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { docZoom } from '../../../fontScale'
import { onEveryEsc } from '../../../shortcuts/esc-observers'

const OPEN_MS = 500
const WARM_MS = 300

interface Shown {
  el: HTMLElement
  name: string
  key: string | undefined
  more: string | undefined
  pointerY: number | undefined
}

const anchorOf = (t: EventTarget | null): HTMLElement | null =>
  t instanceof Element ? t.closest<HTMLElement>('[data-tip]:not([data-tip=""])') : null

function partPointedAt(el: HTMLElement, y: number | undefined): DOMRect {
  const parts = [...el.getClientRects()]
  if (parts.length < 2) return el.getBoundingClientRect()
  return parts.find(({ top, bottom }) => y !== undefined && y >= top && y < bottom) ?? parts[0]!
}

const leftFor = (e: PointerEvent, el: HTMLElement): boolean => !el.contains(e.relatedTarget as Node | null)

export function HouseTooltip(): React.JSX.Element | null {
  const [shown, setShown] = useState<Shown | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let open = false
    let typing = false
    let warmUntil = 0
    let anchor: HTMLElement | null = null
    const dropped = new MutationObserver(() => anchor?.dataset.tip || hide())
    const show = (el: HTMLElement, pointerY?: number): void => {
      if (!el.dataset.tip || (el.dataset.tipCut != null && el.scrollWidth <= el.clientWidth)) return
      open = true
      anchor = el
      dropped.observe(el, { attributes: true, attributeFilter: ['data-tip'] })
      setShown({ el, name: el.dataset.tip, key: el.dataset.key, more: el.dataset.tipMore, pointerY })
    }
    const hide = (): void => {
      clearTimeout(timer)
      dropped.disconnect()
      if (open) warmUntil = Date.now() + WARM_MS
      open = false
      setShown(null)
    }
    const over = (e: PointerEvent): void => {
      if (open && !anchor?.isConnected) hide()
      const el = anchorOf(e.target)
      if (typing || !el || !leftFor(e, el)) return
      clearTimeout(timer)
      const own = el.dataset.tipDelay
      timer = setTimeout(() => show(el, e.clientY), own ? Number(own) : Date.now() < warmUntil ? 0 : OPEN_MS)
    }
    const out = (e: PointerEvent): void => {
      const el = anchorOf(e.target)
      if (el && leftFor(e, el)) hide()
    }
    const movedAfterTyping = (e: PointerEvent): void => {
      typing = false
      over(e)
    }
    const typed = (): void => {
      typing = true
      hide()
      window.addEventListener('pointermove', movedAfterTyping, { once: true })
    }
    const focus = (e: FocusEvent): void => {
      const el = anchorOf(e.target)
      if (el?.matches(':focus-visible')) show(el)
    }
    window.addEventListener('pointerover', over)
    window.addEventListener('pointerout', out)
    window.addEventListener('focusin', focus)
    window.addEventListener('focusout', hide)
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('input', typed, true)
    const offEsc = onEveryEsc(hide)
    return () => {
      offEsc()
      clearTimeout(timer)
      dropped.disconnect()
      window.removeEventListener('pointerover', over)
      window.removeEventListener('pointerout', out)
      window.removeEventListener('focusin', focus)
      window.removeEventListener('focusout', hide)
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('input', typed, true)
      window.removeEventListener('pointermove', movedAfterTyping)
    }
  }, [])

  useLayoutEffect(() => {
    const tip = ref.current
    if (!shown || !tip) return
    const z = docZoom()
    const r = partPointedAt(shown.el, shown.pointerY)
    const [left, top, width, height] = [r.left / z, r.top / z, r.width / z, r.height / z]
    const [w, h] = [tip.offsetWidth, tip.offsetHeight]
    const above = shown.el.hasAttribute('data-tip-above') || top + height + 6 + h + 8 > window.innerHeight / z
    const [x, y] = shown.el.closest('.prail')
      ? [left - w - 8, top + (height - h) / 2]
      : [Math.min(Math.max(8, shown.el.hasAttribute('data-tip-end') ? left + width - w : left + (width - w) / 2), window.innerWidth / z - w - 8), above ? top - h - 6 : top + height + 6]
    tip.style.left = `${x}px`
    tip.style.top = `${y}px`
  }, [shown])

  if (!shown) return null
  return createPortal(
    <div ref={ref} className={shown.key ? 'tip' : 'tip bare'} role="tooltip">
      {shown.name}
      {shown.key && <kbd>{shown.key}</kbd>}
      {shown.more && <small>{shown.more}</small>}
    </div>,
    document.body
  )
}
