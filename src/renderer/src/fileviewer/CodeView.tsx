// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useEffectEvent, useMemo, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { indentOf } from './line-indent'
import type { FileContent } from '@shared/protocol'
import { toLines, useHighlightReady, whenHighlightReady, type Line } from './highlight'
import type { LineRange } from './fileFind'
import { markLine } from './markLine'
import { GutterMarks, conflictLines, type GitLines } from './gitMarks'
import { trace } from '../components/lib/trace'
import { useMeasuredRowHeight, useRowWindow } from '../components/lib/useRowWindow'
import { useT } from '../i18n'

const log = trace('fileviewer')
const MAX_HIGHLIGHT_CHARS = 300_000
const RUN_ROWS = 40

export function CodeView({
  content,
  wrap = false,
  noVirtual = false,
  scrollRef,
  matchesByLine,
  focusLine,
  git
}: {
  content: FileContent
  wrap?: boolean | undefined
  noVirtual?: boolean | undefined
  scrollRef: RefObject<HTMLElement | null>
  matchesByLine?: Map<number, LineRange[]> | undefined
  focusLine?: number | undefined
  git?: GitLines | undefined
}): React.JSX.Element {
  const t = useT()
  const target = content.line
  const probeRef = useRef<HTMLDivElement>(null)
  const markers = useMemo(
    () => (git?.conflict ? conflictLines(content.text ?? '') : null),
    [git?.conflict, content.text]
  )

  const highlightReady = useHighlightReady()
  const lang = content.lang ?? 'plain'
  useEffect(() => {
    if (lang !== 'plain') void whenHighlightReady()
  }, [lang])
  const text = content.text ?? ''
  const shownLang = highlightReady && text.length <= MAX_HIGHLIGHT_CHARS ? lang : 'plain'
  const lines = useMemo(() => toLines(text, shownLang), [text, shownLang])

  useEffect(() => {
    log('code-render', { lang, lines: lines.length, truncated: !!content.truncated })
  }, [lang, lines.length, content.truncated])

  const rowHeight = useMeasuredRowHeight(probeRef)
  const { first, end, padTop, padBottom } = useRowWindow({
    scrollRef,
    windowed: !wrap && !noVirtual,
    rowCount: lines.length,
    rowHeight
  })

  const toLine = useEffectEvent((el: HTMLElement, n: number) => scrollToLine(el, n, rowHeight, wrap))
  useEffect(() => {
    const el = scrollRef.current
    if (!el || target == null) return
    toLine(el, target)
  }, [scrollRef, target, rowHeight, content])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || focusLine == null) return
    toLine(el, focusLine)
  }, [scrollRef, focusLine, rowHeight])

  const rows = lines.slice(first, end).map((tokens, i) => {
    const n = first + i + 1
    const hl = target === n
    const marks = matchesByLine?.get(n)
    return (
      <div key={n} data-n={n} className={`fv-line${hl ? ' hl' : ''}${markers?.has(n) ? ' conflict-mark' : ''}`}>
        <span className="fv-gut">
          {n}
          {git && <GutterMarks n={n} git={git} />}
        </span>
        <span className="fv-txt" style={wrap ? ({ '--indent': indentOf(tokens) } as CSSProperties) : undefined}>
          {marks ? markLine(tokens, marks) : tokens.map(plainToken)}
        </span>
      </div>
    )
  })

  return (
    <div className="fv-pane show">
      {content.truncated && (
        <div className="fv-trunc">
          <svg fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
            <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
          </svg>
          {t('files.code.truncated', { count: t.number(lines.length) })}
        </div>
      )}
      <div className={wrap ? 'fv-code wrap' : 'fv-code'}>
        <div
          ref={probeRef}
          className="fv-line"
          aria-hidden="true"
          style={{ position: 'absolute', visibility: 'hidden', pointerEvents: 'none' }}
        >
          <span className="fv-gut">0</span>
          <span className="fv-txt"> </span>
        </div>
        {padTop > 0 && <div style={{ height: padTop }} aria-hidden="true" />}
        {wrap ? inRuns(rows) : rows}
        {padBottom > 0 && <div style={{ height: padBottom }} aria-hidden="true" />}
      </div>
    </div>
  )
}

function scrollToLine(el: HTMLElement, n: number, rowHeight: number, wrap: boolean): void {
  if (wrap) {
    el.querySelector(`.fv-line[data-n="${n}"]`)?.scrollIntoView({ block: 'center' })
  } else if (rowHeight > 0) {
    el.scrollTop = Math.max(0, (n - 1) * rowHeight - el.clientHeight / 2)
  }
}

function inRuns(rows: ReactNode[]): ReactNode[] {
  return Array.from({ length: Math.ceil(rows.length / RUN_ROWS) }, (_, i) => (
    <div key={i} className="fv-run">
      {rows.slice(i * RUN_ROWS, (i + 1) * RUN_ROWS)}
    </div>
  ))
}

function plainToken(t: Line[number], j: number): ReactNode {
  return t.cls ? (
    <span key={j} className={t.cls}>
      {t.text}
    </span>
  ) : (
    <span key={j}>{t.text}</span>
  )
}
