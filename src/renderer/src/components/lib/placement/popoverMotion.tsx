// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, type ReactNode } from 'react'
import { docZoom, layoutRect } from '../../../fontScale'

export interface PopoverMotion {
  draggable?: boolean | undefined
  resizable?: boolean | undefined
}

interface Box {
  left: number
  top: number
  width: number
  height: number
}

const GRIPS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const
type Grip = (typeof GRIPS)[number]

const CONTROL = 'button, a, input, textarea, select, [role="button"], [role^="menu"], [contenteditable]:not([contenteditable="false"])'
const HEAD = '.ladder-head, .qv-head'
const MIN_W = 320
const MIN_H = 200
const TOP = 38

const CURSOR: Record<Grip, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize'
}

const kept = new Map<string, Box>()

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, Math.max(lo, hi)))

const room = (): { w: number; h: number } => ({ w: innerWidth / docZoom(), h: innerHeight / docZoom() })

function draw(el: HTMLElement, b: Box): void {
  el.classList.add('placed')
  el.style.left = `${b.left}px`
  el.style.top = `${b.top}px`
  el.style.width = `${b.width}px`
  el.style.height = `${b.height}px`
}

function place(el: HTMLElement, key: string, b: Box): void {
  draw(el, b)
  kept.set(key, b)
}

function wholeInWindow(b: Box): Box {
  const { w, h } = room()
  const width = Math.min(b.width, w)
  const height = Math.min(b.height, h - TOP)
  return { width, height, left: clamp(b.left, 0, w - width), top: clamp(b.top, TOP, h - height) }
}

function unplace(el: HTMLElement, key: string): void {
  el.classList.remove('placed')
  for (const p of ['left', 'top', 'width', 'height']) el.style.removeProperty(p)
  kept.delete(key)
}

const moved = (b: Box, dx: number, dy: number): Box => {
  const { w, h } = room()
  return { ...b, left: clamp(b.left + dx, 0, w - b.width), top: clamp(b.top + dy, TOP, h - b.height) }
}

function sized(b: Box, grip: Grip, dx: number, dy: number): Box {
  const { w, h } = room()
  let [l, t, r, btm] = [b.left, b.top, b.left + b.width, b.top + b.height]
  if (grip.includes('w')) l = clamp(l + dx, 0, r - MIN_W)
  if (grip.includes('e')) r = clamp(r + dx, l + MIN_W, w)
  if (grip.includes('n')) t = clamp(t + dy, TOP, btm - MIN_H)
  if (grip.includes('s')) btm = clamp(btm + dy, t + MIN_H, h)
  return { left: l, top: t, width: r - l, height: btm - t }
}

function track(e: React.PointerEvent, cursor: string, step: (dx: number, dy: number) => void): void {
  e.preventDefault()
  const [x0, y0, z] = [e.clientX, e.clientY, docZoom()]
  const body = document.body
  body.style.setProperty('--pop-cursor', cursor)
  body.classList.add('pop-dragging', 'panel-dragging')
  const move = (ev: PointerEvent): void => step((ev.clientX - x0) / z, (ev.clientY - y0) / z)
  const up = (): void => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    body.classList.remove('pop-dragging', 'panel-dragging')
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

const onHead = (e: React.PointerEvent | React.MouseEvent, head: string): boolean => {
  const t = e.target as Element
  return !!t.closest(head) && !t.closest(CONTROL)
}

export function usePopoverMotion(
  ref: React.RefObject<HTMLElement | null>,
  key: string,
  { draggable = false, resizable = false }: PopoverMotion,
  head: string = HEAD
): { props: React.HTMLAttributes<HTMLElement>; grips: ReactNode } {
  const on = draggable || resizable
  useLayoutEffect(() => {
    if (!on) return
    const fit = (): void => {
      const b = kept.get(key)
      if (b && ref.current) draw(ref.current, wholeInWindow(b))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [ref, key, on])
  if (!on) return { props: {}, grips: null }

  const start = (e: React.PointerEvent, cursor: string, next: (b: Box, dx: number, dy: number) => Box): void => {
    const el = ref.current
    if (!el || e.button !== 0) return
    const b0 = layoutRect(el)
    track(e, cursor, (dx, dy) => place(el, key, next(b0, dx, dy)))
  }
  const props: React.HTMLAttributes<HTMLElement> = {
    onDoubleClick: (e) => {
      if (ref.current && onHead(e, head)) unplace(ref.current, key)
    }
  }
  if (draggable)
    props.onPointerDown = (e) => {
      if (onHead(e, head)) start(e, 'grabbing', moved)
    }
  const grips = resizable
    ? GRIPS.map((g) => (
        <div key={g} className={`pop-grip ${g}`} aria-hidden onPointerDown={(e) => start(e, CURSOR[g], (b, dx, dy) => sized(b, g, dx, dy))} />
      ))
    : null
  return { props, grips }
}
