// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react'
import { ReaderPane } from './ReaderPane'
import { rowKey, splitRows } from './rows'
import { anchors, mapY, spanY, type Tops } from './geometry'
import { drawSeam, drawStrip, type DrawChange } from './draw'
import { scrollPaneTo, stripClick, useFindingMarks, useFrame, useKeepPlace, type ViewProps } from './views'
import { useRowHeights } from './useRowHeights'
import type { RowCtx } from './PaneRow'

type Side = 'l' | 'r'

export function SideBySide({
  model,
  tok,
  wrap,
  sync,
  cur,
  onCur,
  openAt,
  onFold,
  marks,
  navRef,
  placeRef,
  wentRef,
  findings
}: ViewProps & { sync: boolean }): React.JSX.Element {
  const { l, r } = useMemo(() => splitRows(model.segs, model.changes.length), [model])
  const { probe, lineH, foldH } = useRowHeights()
  const paneL = useRef<HTMLDivElement>(null)
  const paneR = useRef<HTMLDivElement>(null)
  const topsL = useRef<Tops>(new Float64Array(1))
  const topsR = useRef<Tops>(new Float64Array(1))
  const seamRef = useRef<SVGSVGElement>(null)
  const ovL = useRef<HTMLDivElement>(null)
  const ovR = useRef<HTMLDivElement>(null)
  const leader = useRef<Side>('r')

  const draws: DrawChange[] = useMemo(
    () => model.changes.map((c) => ({ kind: c.kind })),
    [model]
  )
  const pane = (s: Side): HTMLDivElement | null => (s === 'l' ? paneL.current : paneR.current)
  const geo = (s: Side) =>
    s === 'l' ? { tops: topsL.current, spans: l.spans } : { tops: topsR.current, spans: r.spans }

  const { hits, ticks, below } = useFindingMarks(r.rows, findings, (row) => navRef.current?.toRow(rowKey(1, row)), wentRef)
  const draw = useFrame(() => {
    const pl = paneL.current
    const pr = paneR.current
    if (!pl || !pr) return
    if (seamRef.current)
      drawSeam(seamRef.current, draws, { ...geo('l'), scroll: pl.scrollTop }, { ...geo('r'), scroll: pr.scrollTop })
    if (ovL.current) drawStrip(ovL.current, pl, draws, { ...geo('l'), cur })
    if (ovR.current) drawStrip(ovR.current, pr, draws, { ...geo('r'), cur, ticks })
  })

  const follow = (from: Side): void => {
    const src = pane(from)
    const dst = pane(from === 'l' ? 'r' : 'l')
    if (!src || !dst) return
    const a = anchors(topsL.current, topsR.current, l.spans, r.spans)
    const y = mapY(a, src.scrollTop + src.clientHeight / 2, from === 'l' ? 0 : 1)
    dst.scrollTop = y - dst.clientHeight / 2
  }
  const onScroll = (s: Side): void => {
    const src = pane(s)
    const dst = pane(s === 'l' ? 'r' : 'l')
    if (src && dst && dst.scrollLeft !== src.scrollLeft) dst.scrollLeft = src.scrollLeft
    if (sync && s === leader.current) follow(s)
    draw()
  }
  const onLayout = (): void => {
    if (sync) follow(leader.current)
    draw()
  }
  useEffect(draw, [draws, cur, ticks])
  const { keepPlace, holdPlace } = useKeepPlace({ placeRef, wrap }, r.rows, topsR, paneR)
  const lineUp = useEffectEvent(() => {
    leader.current = 'r'
    follow('r')
  })
  useLayoutEffect(() => lineUp(), [wrap])
  const layout = useEffectEvent(onLayout)
  useEffect(() => {
    const ro = new ResizeObserver(() => layout())
    if (paneR.current) ro.observe(paneR.current)
    return () => ro.disconnect()
  }, [])

  useImperativeHandle(navRef, () => ({
    keepPlace,
    toChange: (b) => {
      const c = model.changes[b]
      if (!c) return
      const s: Side = c.add.length ? 'r' : 'l'
      leader.current = s
      const p = pane(s)
      if (p) scrollPaneTo(p, spanY(geo(s).tops, geo(s).spans[b]!)[0])
      const o = pane(s === 'l' ? 'r' : 'l')
      if (!sync && o) scrollPaneTo(o, spanY(geo(s === 'l' ? 'r' : 'l').tops, geo(s === 'l' ? 'r' : 'l').spans[b]!)[0])
    },
    toRow: (key) => {
      const s: Side = key >= 1e7 ? 'r' : 'l'
      const p = pane(s)
      if (!p) return
      leader.current = s
      const t = geo(s).tops
      const row = key % 1e7
      p.scrollTop = Math.max(0, (t[row] ?? 0) - p.clientHeight * 0.4)
    }
  }))

  const base = { tok, cur, onFold, onPick: onCur }
  const ctxL: RowCtx = useMemo(() => ({ ...base, side: 'l' }), [tok, cur, onFold, onCur])
  const ctxR: RowCtx = useMemo(() => ({ ...base, side: 'r', openAt }), [tok, cur, onFold, onCur, openAt])
  const go = (b: number): void => {
    onCur(b)
    navRef.current?.toChange(b)
  }

  return (
    <div className="dbody split">
      {probe}
      <div className="ov l" ref={ovL} aria-hidden onClick={(e) => stripClick(e, paneL.current, { go, lead: () => (leader.current = 'l') })} />
      <ReaderPane
        pane={0}
        rows={l.rows}
        ctx={ctxL}
        marks={marks}
        wrap={wrap}
        lineH={lineH}
        foldH={foldH}
        scrollRef={paneL}
        topsRef={topsL}
        onScroll={() => onScroll('l')}
        onLead={() => (leader.current = 'l')}
        onLayout={onLayout}
        className="pl"
      />
      <svg
        className="seam"
        ref={seamRef}
        aria-hidden
        onWheel={(e) => {
          leader.current = 'r'
          paneR.current?.scrollBy(e.deltaX, e.deltaY)
        }}
      />
      <ReaderPane
        pane={1}
        rows={r.rows}
        ctx={ctxR}
        marks={marks}
        hits={hits}
        below={below}
        wrap={wrap}
        lineH={lineH}
        foldH={foldH}
        scrollRef={paneR}
        topsRef={topsR}
        onScroll={() => onScroll('r')}
        onLead={() => (leader.current = 'r')}
        onLayout={() => (holdPlace(), onLayout())}
        className="pr"
      />
      <div
        className="ov r"
        ref={ovR}
        aria-hidden
        onClick={(e) => stripClick(e, paneR.current, { go, lead: () => (leader.current = 'r'), find: findings?.onPick })}
      />
    </div>
  )
}
