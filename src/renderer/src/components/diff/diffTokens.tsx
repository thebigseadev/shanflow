// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment, type ReactNode } from 'react'
import { toLines, highlightLines, type Line } from '../../fileviewer/highlight'
import { markLine } from '../../fileviewer/markLine'
import type { LineRange } from '../../fileviewer/fileFind'

export type { Line }

export type TextShown = (props: { text: string }) => ReactNode

export function lineTokens(text: string, lang: string): Line {
  return toLines(text, lang)[0] ?? []
}

export function bodyTokens(text: string, lang: string): Line[] {
  const lines = highlightLines(text, lang)
  if (lines.length > 1 && lines[lines.length - 1]?.length === 0) lines.pop()
  return lines
}

const TOKEN_CACHE_MAX = 20_000
const tokenCache = new Map<string, Line>()

const isAlwaysPlain = (lang: string): boolean => !lang || lang === 'plain' || lang === 'markdown'

function cacheToken(key: string, toks: Line): void {
  tokenCache.set(key, toks)
  for (const k of tokenCache.keys()) {
    if (tokenCache.size <= TOKEN_CACHE_MAX) break
    tokenCache.delete(k)
  }
}

export function makeLineTokenizer(lang: string, ready: boolean): (text: string) => Line {
  return (text: string) => {
    const key = `${lang}\0${text}`
    const cached = tokenCache.get(key)
    if (cached) return cached
    const toks = lineTokens(text, lang)
    if (isAlwaysPlain(lang) || ready) cacheToken(key, toks)
    return toks
  }
}

export function DiffText({
  tokens,
  marks,
  emph,
  codes: Codes
}: {
  tokens: Line
  marks?: LineRange[] | undefined
  emph?: LineRange[] | undefined
  codes?: TextShown | undefined
}) {
  const shown = (text: string): ReactNode => (Codes ? <Codes text={text} /> : text)
  if (tokens.length === 0) return <>{' '}</>
  if (marks && marks.length) return <>{markLine(tokens, marks)}</>
  if (emph && emph.length) return <>{markLine(tokens, emph, 'ild')}</>
  return (
    <>
      {tokens.map((t, i) =>
        t.cls ? (
          <span key={i} className={t.cls}>
            {shown(t.text)}
          </span>
        ) : (
          <Fragment key={i}>{shown(t.text)}</Fragment>
        )
      )}
    </>
  )
}
