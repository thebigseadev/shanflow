// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef } from 'react'
import { docZoom } from '../../../fontScale'
import { PANEL_FLOOR_PX } from './mode'

export interface DragEdgeProps {
  side?: 'left' | 'right' | 'top'
  label: string
  min?: () => number
  max: () => number
  width: () => number
  set: (px: number | null) => void
  live?: ((px: number | null) => void) | undefined
  className?: string | undefined
}

const STEP = 16
const BIG_STEP = 64
const floor = (): number => PANEL_FLOOR_PX

export function DragEdge({ side = 'left', label, min = floor, max, width, set, live, className }: DragEdgeProps): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const sign = side === 'right' ? 1 : -1
  const vertical = side === 'top'

  const aria = (): void => {
    const el = ref.current
    if (!el) return
    el.setAttribute('aria-valuemin', String(Math.round(min())))
    el.setAttribute('aria-valuemax', String(Math.round(Math.max(min(), max()))))
    el.setAttribute('aria-valuenow', String(Math.round(width())))
  }
  const put = (w: number): void => {
    const to = Math.round(Math.max(min(), Math.min(w, max())))
    if (to !== Math.round(width())) set(to)
    aria()
  }
  const reset = (): void => {
    set(null)
    aria()
  }
  const ariaRef = useRef(aria)
  ariaRef.current = aria
  useEffect(() => ariaRef.current(), [])
  const endDrag = useRef<(() => void) | null>(null)
  useLayoutEffect(() => () => endDrag.current?.(), [])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    e.preventDefault()
    const el = e.currentTarget
    const x0 = vertical ? e.clientY : e.clientX
    const w0 = width()
    const zoom = docZoom()
    const lo = min()
    const hi = Math.max(lo, max())
    const fit = (px: number): number => Math.round(Math.max(lo, Math.min(px, hi)))
    const start = fit(w0)
    let last = start
    el.setPointerCapture?.(e.pointerId)
    el.classList.add('drag')
    document.body.classList.add('edge-dragging', 'panel-dragging', ...(vertical ? ['edge-rows'] : []))
    const move = (ev: PointerEvent): void => {
      const w = fit(w0 + (sign * ((vertical ? ev.clientY : ev.clientX) - x0)) / zoom)
      if (w === last) return
      last = w
      ;(live ?? set)(w)
      el.setAttribute('aria-valuenow', String(w))
    }
    const end = (): void => {
      endDrag.current = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.classList.remove('drag')
      document.body.classList.remove('edge-dragging', 'panel-dragging', 'edge-rows')
      live?.(null)
    }
    const up = (): void => {
      end()
      if (live && last !== start) set(last)
      aria()
    }
    endDrag.current = end
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const keyWidth = (key: string, shift: boolean): number | null | undefined => {
    const step = shift ? BIG_STEP : STEP
    switch (vertical ? key.replace('Up', 'Left').replace('Down', 'Right') : key) {
      case 'ArrowLeft':
        return width() - sign * step
      case 'ArrowRight':
        return width() + sign * step
      case 'Home':
        return min()
      case 'End':
        return max()
      case 'Enter':
        return null
    }
    return undefined
  }
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const w = keyWidth(e.key, e.shiftKey)
    if (w === undefined) return
    if (w === null) reset()
    else put(w)
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <div
      ref={ref}
      className={`drag-edge${vertical ? ' top' : ''}${className ? ` ${className}` : ''}`}
      role="separator"
      aria-orientation={vertical ? 'horizontal' : 'vertical'}
      aria-label={label}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={reset}
      onFocus={aria}
      onKeyDown={onKeyDown}
    />
  )
}
