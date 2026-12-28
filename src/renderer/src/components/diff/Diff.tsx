// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useMemo, useRef, type ReactNode, type RefObject } from 'react'
import type { DiffLine } from '@shared/protocol'
import { DiffText, makeLineTokenizer, type TextShown } from './diffTokens'
import { wordMarks } from './intraline'
import { useVirtualRows } from '../lib/useRowWindow'
import { useHighlightReady } from '../../fileviewer/highlight'
import type { LineRange } from '../../fileviewer/fileFind'

export function Diff({
  hunks,
  lang = 'plain',
  scrollRef,
  flashRow,
  signs = false,
  find,
  intraline = false,
  codes: Codes
}: {
  hunks: DiffLine[]
  lang?: string | undefined
  scrollRef?: RefObject<HTMLElement | null> | undefined
  flashRow?: number | undefined
  signs?: boolean
  find?: Map<number, LineRange[]> | undefined
  intraline?: boolean
  codes?: TextShown | undefined
}) {
  const highlightReady = useHighlightReady()
  const tok = useMemo(() => makeLineTokenizer(lang, highlightReady), [lang, highlightReady])
  const emph = useMemo(() => (intraline ? wordMarks(hunks) : undefined), [intraline, hunks])

  const probeRef = useRef<HTMLDivElement>(null)
  const { first, end, padTop, padBottom, windowing } = useVirtualRows({
    scrollRef,
    probeRef,
    rowCount: hunks.length
  })
  const lo = windowing ? first : 0
  const hi = windowing ? end : hunks.length

  return (
    <div className={`diff${signs ? ' signed' : ''}`}>
      {windowing && (
        <div ref={probeRef} className="ln ctx" aria-hidden style={PROBE}>
          <div className="gut">0</div>
          <div className="txt"> </div>
        </div>
      )}
      {windowing && padTop > 0 && <div aria-hidden style={{ height: padTop }} />}
      {hunks.slice(lo, hi).map((l, k) => {
        const i = lo + k
        const flash = i === flashRow ? ' chg-flash' : ''
        if (l.type === 'hunk') {
          return <HunkHeaderRow key={i} text={Codes ? <Codes text={l.text} /> : l.text} flash={flash} rowIndex={i} />
        }
        const cls = l.type === 'add' ? 'add' : l.type === 'del' ? 'del' : 'ctx'
        const gut = l.type === 'add' ? l.newNo : l.type === 'del' ? l.oldNo : l.newNo
        const sign = l.type === 'add' ? '+' : l.type === 'del' ? '−' : ''
        return (
          <div className={`ln ${cls}${flash}`} key={i} data-row={i}>
            <div className="gut">{gut ?? ''}</div>
            <div className="txt">
              {signs && <span className="sg">{sign}</span>}
              <DiffText tokens={tok(l.text)} marks={find?.get(i)} emph={emph?.get(i)} codes={Codes} />
            </div>
          </div>
        )
      })}
      {windowing && padBottom > 0 && <div aria-hidden style={{ height: padBottom }} />}
    </div>
  )
}

function HunkHeaderRow({
  text,
  flash,
  rowIndex
}: {
  text: ReactNode
  flash: string
  rowIndex: number
}): React.JSX.Element {
  return (
    <div className={`ln hh${flash}`} data-row={rowIndex}>
      <div className="gut" />
      <div className="txt">
        {text}
      </div>
    </div>
  )
}

const PROBE = {
  position: 'absolute',
  visibility: 'hidden',
  pointerEvents: 'none'
} as const
