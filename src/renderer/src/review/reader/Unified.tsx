// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { ReaderPane } from './ReaderPane'
import { rowKey, unifiedRows } from './rows'
import { spanY, type Tops } from './geometry'
import { drawStrip, type DrawChange } from './draw'
import { scrollPaneTo, stripClick, useFindingMarks, useFrame, useKeepPlace, type ViewProps } from './views'
import { useRowHeights } from './useRowHeights'
import type { RowCtx } from './PaneRow'

export function Unified({
  model,
  tok,
  wrap,
  cur,
  onCur,
  openAt,
  onFold,
  marks,
  navRef,
  placeRef,
  wentRef,
  findings
}: ViewProps): React.JSX.Element {
  const p = useMemo(() => unifiedRows(model.segs, model.changes.length), [model])
  const { probe, lineH, foldH } = useRowHeights()
  const paneRef = useRef<HTMLDivElement>(null)
  const tops = useRef<Tops>(new Float64Array(1))
  const ov = useRef<HTMLDivElement>(null)
  const draws: DrawChange[] = useMemo(
    () => model.changes.map((c) => ({ kind: c.kind })),
    [model]
  )
  const { hits, ticks, below } = useFindingMarks(p.rows, findings, (row) => navRef.current?.toRow(rowKey(0, row)), wentRef)
  const draw = useFrame(() => {
    if (ov.current && paneRef.current)
      drawStrip(ov.current, paneRef.current, draws, { tops: tops.current, spans: p.spans, cur, ticks })
  })
  useEffect(draw, [draws, cur, ticks])
  const { keepPlace, holdPlace } = useKeepPlace({ placeRef, wrap }, p.rows, tops, paneRef)
  useEffect(() => {
    const ro = new ResizeObserver(draw)
    if (paneRef.current) ro.observe(paneRef.current)
    return () => ro.disconnect()
  }, [draw])

  useImperativeHandle(navRef, () => ({
    keepPlace,
    toChange: (b) => {
      const s = p.spans[b]
      if (s && paneRef.current) scrollPaneTo(paneRef.current, spanY(tops.current, s)[0])
    },
    toRow: (key) => {
      const el = paneRef.current
      if (el) el.scrollTop = Math.max(0, (tops.current[key % 1e7] ?? 0) - el.clientHeight * 0.4)
    }
  }))
  const ctx: RowCtx = useMemo(
    () => ({ side: 'u', tok, cur, onFold, onPick: onCur, openAt }),
    [tok, cur, onFold, onCur, openAt]
  )
  const go = (b: number): void => {
    onCur(b)
    navRef.current?.toChange(b)
  }
  return (
    <div className="dbody uni">
      {probe}
      <ReaderPane
        pane={0}
        rows={p.rows}
        ctx={ctx}
        marks={marks}
        hits={hits}
        below={below}
        wrap={wrap}
        lineH={lineH}
        foldH={foldH}
        scrollRef={paneRef}
        topsRef={tops}
        onScroll={draw}
        onLead={() => {}}
        onLayout={() => (holdPlace(), draw())}
        className="pu"
      />
      <div
        className="ov r"
        ref={ov}
        aria-hidden
        onClick={(e) => stripClick(e, paneRef.current, { go, lead: () => {}, find: findings?.onPick })}
      />
    </div>
  )
}
