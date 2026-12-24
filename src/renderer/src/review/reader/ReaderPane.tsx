// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { LineRange } from '../../fileviewer/fileFind'
import { docZoom } from '../../fontScale'
import { EmptyGut, PaneRow, TailRow, type RowCtx } from './PaneRow'
import { arithmeticTops, measuredTops, visibleRange, type Tops } from './geometry'
import { rowKey, type Row } from './rows'

const WINDOW_FROM = 150
const SLOT_H = 30

function useSlotHeights(
  linesRef: RefObject<HTMLDivElement | null>,
  below: Map<number, ReactNode> | undefined,
  shown: string
): Map<number, number> | undefined {
  const [heights, setHeights] = useState<Map<number, number>>(new Map())
  const keys = below?.size ? [...below.keys()].join() : ''
  useLayoutEffect(() => {
    const el = linesRef.current
    if (!el || !keys) return
    const slots = [...el.querySelectorAll<HTMLElement>(':scope > .crc-slot')]
    const measure = (): void =>
      setHeights((prev) => {
        const next = new Map(prev)
        for (const s of slots) next.set(Number(s.dataset['row']), s.getBoundingClientRect().height / docZoom())
        return [...next].every(([i, h]) => Math.abs((prev.get(i) ?? -1) - h) < 0.5) ? prev : next
      })
    measure()
    const ro = new ResizeObserver(measure)
    for (const s of slots) ro.observe(s)
    return () => ro.disconnect()
  }, [keys, shown])
  return useMemo(
    () => (keys ? new Map(keys.split(',').map((k) => [Number(k), heights.get(Number(k)) ?? SLOT_H])) : undefined),
    [keys, heights]
  )
}

export function ReaderPane({
  pane,
  rows,
  ctx,
  marks,
  hits,
  below,
  wrap,
  lineH,
  foldH,
  scrollRef,
  topsRef,
  onScroll,
  onLead,
  onLayout,
  className
}: {
  pane: 0 | 1
  rows: Row[]
  ctx: RowCtx
  marks: Map<number, LineRange[]> | undefined
  hits?: Map<number, string> | undefined
  below?: Map<number, ReactNode> | undefined
  wrap: boolean
  lineH: number
  foldH: number
  scrollRef: RefObject<HTMLDivElement | null>
  topsRef: { current: Tops }
  onScroll: () => void
  onLead: () => void
  onLayout: () => void
  className: string
}): React.JSX.Element {
  const linesRef = useRef<HTMLDivElement>(null)
  const windowed = !wrap && lineH > 0 && rows.length > WINDOW_FROM
  const [range, setRange] = useState<[number, number]>([0, Math.min(rows.length, 120)])
  const extra = useSlotHeights(linesRef, below, windowed ? range.join() : '')
  const arith = useMemo(
    () => (wrap || lineH <= 0 ? null : arithmeticTops(rows, lineH, foldH, extra)),
    [rows, wrap, lineH, foldH, extra]
  )
  if (arith) topsRef.current = arith

  const recompute = (): void => {
    const el = scrollRef.current
    if (!el || !windowed || !arith) return
    const next = visibleRange(arith, el.scrollTop, el.clientHeight)
    setRange((prev) => (prev[0] === next[0] && prev[1] === next[1] ? prev : next))
  }
  useLayoutEffect(recompute, [windowed, arith])

  useLayoutEffect(() => {
    if (arith) {
      onLayout()
      return
    }
    const el = linesRef.current
    if (!el) return
    const measure = (): void => {
      topsRef.current = measuredTops(el, rows.length)
      onLayout()
    }
    measure()
    const ro = new ResizeObserver(() => {
      measure()
      el.classList.add('laid-out')
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [arith, rows, ctx, below])

  const scroll = useEffectEvent((): void => {
    recompute()
    onScroll()
  })
  const lead = useEffectEvent(onLead)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.addEventListener('scroll', scroll, { passive: true })
    el.addEventListener('wheel', lead, { passive: true })
    el.addEventListener('pointerdown', lead, { passive: true })
    el.addEventListener('keydown', lead)
    return () => {
      el.removeEventListener('scroll', scroll)
      el.removeEventListener('wheel', lead)
      el.removeEventListener('pointerdown', lead)
      el.removeEventListener('keydown', lead)
    }
  }, [scrollRef])

  const [lo, hi] = windowed ? range : [0, rows.length]
  const padTop = windowed && arith ? arith[lo]! : 0
  const padBottom = windowed && arith ? arith[rows.length]! - arith[hi]! : 0
  return (
    <div className={`pane ${className}`} ref={scrollRef} tabIndex={-1}>
      <div className="lines" ref={linesRef}>
        {padTop > 0 && <div aria-hidden style={{ height: padTop }} />}
        {rows.slice(lo, hi).map((r, k) => {
          const slot = below?.get(lo + k)
          return (
            <Fragment key={lo + k}>
              <PaneRow r={r} ctx={ctx} marks={marks?.get(rowKey(pane, lo + k))} hit={hits?.get(lo + k)} />
              {slot && (
                <div className="crc-slot" data-row={lo + k}>
                  <EmptyGut side={ctx.side} className="crc-gut" />
                  <div className="crc-slot-in">{slot}</div>
                </div>
              )}
            </Fragment>
          )
        })}
        {padBottom > 0 && <div aria-hidden style={{ height: padBottom }} />}
        <TailRow side={ctx.side} />
      </div>
    </div>
  )
}
