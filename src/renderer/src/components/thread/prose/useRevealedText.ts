// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useReducer, useRef } from 'react'
import { SWEEP_STEP_MS, SWEEP_LAG_CAP_MS } from './stream-spawn'

const MAX_PENDING = Math.floor(SWEEP_LAG_CAP_MS / SWEEP_STEP_MS)

const TOKEN = /\s*\S+\s*/y
function nextBoundary(text: string, from: number): number {
  TOKEN.lastIndex = from
  return TOKEN.exec(text) ? TOKEN.lastIndex : text.length
}

const BLOCK_MARKS = /^(?:\s*(?:#{1,6}|>|[-*+]|\d+[.)]|\[[ xX]\])\s)*/
const firstWord = (text: string): number => nextBoundary(text, BLOCK_MARKS.exec(text)![0].length)

function capBacklog(text: string, from: number): number {
  const bounds: number[] = []
  for (let b = from; b < text.length; ) bounds.push((b = nextBoundary(text, b)))
  const over = bounds.length - MAX_PENDING
  return over > 0 ? bounds[over - 1]! : from
}

export function useRevealedText(text: string, live: boolean, hold = false, fromStart = false): string {
  const cursor = useRef(fromStart ? 0 : text.length)
  const nextAt = useRef(0)
  const everLive = useRef(live)
  const [, bump] = useReducer((n: number) => n + 1, 0)
  if (live) everLive.current = true
  if (!everLive.current) cursor.current = text.length
  if (!hold && cursor.current === 0 && text) {
    cursor.current = firstWord(text)
    nextAt.current = Date.now() + SWEEP_STEP_MS
  }

  useEffect(() => {
    if (hold) {
      nextAt.current = 0
      return
    }
    const step = (): void => {
      let c = cursor.current
      if (c >= text.length) return
      const now = Date.now()
      if (nextAt.current < now) nextAt.current = now
      while (c < text.length && nextAt.current <= now) {
        c = nextBoundary(text, c)
        nextAt.current += SWEEP_STEP_MS
      }
      c = capBacklog(text, c)
      if (c !== cursor.current) {
        cursor.current = c
        bump()
      }
    }
    step()
    if (!live && cursor.current >= text.length) return
    const t = setInterval(() => {
      step()
      if (!live && cursor.current >= text.length) clearInterval(t)
    }, SWEEP_STEP_MS)
    return () => clearInterval(t)
  }, [text, live, hold])

  return cursor.current >= text.length ? text : text.slice(0, cursor.current)
}
