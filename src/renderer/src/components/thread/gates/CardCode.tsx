// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useMemo } from 'react'
import { hiddenLabel, shownParts } from '@shared/card-values'
import { highlightLines, useHighlightReady, whenHighlightReady, type Token } from '../../../fileviewer/highlight'
import { DiffText } from '../../diff/diffTokens'
import { CmdWords } from '../actions/CmdWords'
import { HIDDEN_INK, shellTokens } from '../actions/shellTokens'
import { Codes } from './HiddenCodes'

export interface CardText {
  text: string
  shown: string
  kept: number
}

const LONG = 50_000

const lengthOf = (code: string): number => String.fromCodePoint(parseInt(code.slice(2), 16)).length

function firstOf(tokens: Token[], kept: number): Token[] {
  const out: Token[] = []
  for (const { text, cls } of tokens) {
    if (kept <= 0) break
    out.push({ text: text.slice(0, kept), cls })
    kept -= text.length
  }
  return out
}

function inColours(whole: Token[], { shown, kept }: CardText): Token[] {
  const inks = firstOf(whole, kept)
  let [at, ink, used] = [0, 0, 0]
  const take = (count: number): Token[] => {
    const out: Token[] = []
    for (const end = at + count; at < end; ) {
      const next = inks[ink]
      const n = next ? Math.min(end - at, next.text.length - used) : end - at
      out.push({ text: shown.slice(at, at + n), cls: next?.cls ?? '' })
      at += n
      used += n
      if (used === next?.text.length) [ink, used] = [ink + 1, 0]
    }
    return out
  }
  return shownParts(shown).flatMap((part) => {
    if (typeof part === 'string') return take(part.length)
    take(part.count * lengthOf(part.code))
    return { text: hiddenLabel(part), cls: HIDDEN_INK }
  })
}

export function PlainText({ shown }: CardText) {
  return <Codes text={shown} />
}

export function CommandText(card: CardText) {
  const { text, kept } = card
  const tokens = useMemo(() => shellTokens(text), [text])
  const Drawn = text.length > LONG ? DiffText : CmdWords
  return <Drawn key={kept} tokens={inColours(tokens, card)} />
}

function scriptTokens(text: string, ready: boolean): Token[] {
  if (!ready) void whenHighlightReady()
  return highlightLines(text, ready && text.length <= LONG ? 'javascript' : 'plain').flatMap((line, i) => (i ? [{ text: '\n', cls: '' }, ...line] : line))
}

export function ScriptText(card: CardText) {
  const { text, kept } = card
  const ready = useHighlightReady()
  const tokens = useMemo(() => scriptTokens(text, ready), [text, ready])
  return <DiffText key={kept} tokens={inColours(tokens, card)} />
}
