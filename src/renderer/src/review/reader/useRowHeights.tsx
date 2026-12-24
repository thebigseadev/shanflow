// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'
import { useMeasuredRowHeight } from '../../components/lib/useRowWindow'

let last = { lineH: 20, foldH: 24 }
const PROBE = { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', left: 0, top: 0 } as const

export function useRowHeights(): { probe: React.JSX.Element; lineH: number; foldH: number } {
  const lineRef = useRef<HTMLDivElement>(null)
  const foldRef = useRef<HTMLDivElement>(null)
  const lineH = useMeasuredRowHeight(lineRef) || last.lineH
  const foldH = useMeasuredRowHeight(foldRef) || last.foldH
  useEffect(() => void (last = { lineH, foldH }), [lineH, foldH])
  const probe = (
    <div className="lines" aria-hidden style={PROBE}>
      <div className="r probe" ref={lineRef}>
        <span className="tx">0</span>
      </div>
      <div className="r fold probe" ref={foldRef}>
        <span className="tx">0</span>
      </div>
    </div>
  )
  return { probe, lineH, foldH }
}
