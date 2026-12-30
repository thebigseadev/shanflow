// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { docZoom } from '../../fontScale'

const INITIAL_ROWS = 60

export interface RowWindow {
  first: number
  end: number
  padTop: number
  padBottom: number
}

export function computeRowWindow(
  scrollTop: number,
  clientHeight: number,
  rowCount: number,
  rowHeight: number,
  overscan = 8
): RowWindow {
  if (rowHeight <= 0 || rowCount <= 0) {
    return { first: 0, end: rowCount, padTop: 0, padBottom: 0 }
  }
  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
  const visible = Math.ceil(clientHeight / rowHeight)
  const end = Math.min(rowCount, first + visible + overscan * 2)
  return {
    first,
    end,
    padTop: first * rowHeight,
    padBottom: Math.max(0, rowCount - end) * rowHeight
  }
}

export function useMeasuredRowHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = (): void => {
      const next = el.getBoundingClientRect().height / docZoom()
      if (next > 0) setHeight((prev) => (Math.abs(prev - next) < 0.5 ? prev : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return height
}

export function useRowWindow(opts: {
  scrollRef: RefObject<HTMLElement | null>
  rowCount: number
  rowHeight: number
  overscan?: number | undefined
  windowed?: boolean | undefined
}): RowWindow {
  const { scrollRef, rowCount, rowHeight, overscan = 8, windowed = true } = opts
  const [range, setRange] = useState<{ first: number; end: number }>({
    first: 0,
    end: Math.min(rowCount, INITIAL_ROWS)
  })
  const [wasWindowed, setWasWindowed] = useState(windowed)
  if (windowed !== wasWindowed) {
    setWasWindowed(windowed)
    if (!windowed) setRange({ first: 0, end: rowCount })
  }

  useEffect(() => {
    const el = windowed ? scrollRef.current : null
    if (!el || rowHeight <= 0) {
      setRange({ first: 0, end: el ? Math.min(rowCount, INITIAL_ROWS) : rowCount })
      return
    }
    const recompute = (): void => {
      const w = computeRowWindow(el.scrollTop, el.clientHeight, rowCount, rowHeight, overscan)
      setRange((r) => (r.first === w.first && r.end === w.end ? r : { first: w.first, end: w.end }))
    }
    recompute()
    el.addEventListener('scroll', recompute, { passive: true })
    const ro = new ResizeObserver(recompute)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', recompute)
      ro.disconnect()
    }
  }, [scrollRef, rowCount, rowHeight, overscan, windowed])

  const first = Math.min(range.first, Math.max(0, rowCount))
  const end = Math.min(range.end, rowCount)
  return {
    first,
    end,
    padTop: first * rowHeight,
    padBottom: Math.max(0, rowCount - end) * rowHeight
  }
}

export function useVirtualRows(opts: {
  scrollRef: RefObject<HTMLElement | null> | undefined
  probeRef: RefObject<HTMLElement | null>
  rowCount: number
  overscan?: number
}): RowWindow & { windowing: boolean } {
  const { scrollRef, probeRef, rowCount, overscan } = opts
  const noScroll = useRef<HTMLElement | null>(null)
  const rowHeight = useMeasuredRowHeight(probeRef)
  const win = useRowWindow({ scrollRef: scrollRef ?? noScroll, rowCount, rowHeight, overscan })
  return { ...win, windowing: !!scrollRef }
}
