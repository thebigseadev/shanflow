// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
// Packs what a fork did after it was carried over into one message for the
// session it came from, so that session can pick up the result.
import type { HistoryItem, Session } from './protocol'

/** Longest report sent back; older exchanges are dropped first. */
export const FORK_REPORT_MAX_CHARS = 12_000
/** Longest single prompt or answer kept in the report. */
export const FORK_REPORT_ENTRY_CHARS = 4_000

export interface ForkReportWords {
  header: string
  you: string
  agent: string
  dropped: (count: number) => string
}

interface Exchange {
  prompt: string
  answers: string[]
}

const clip = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s)

function exchangesAfterCarry(items: HistoryItem[]): Exchange[] {
  const from = items.findLastIndex((it) => it.kind === 'carried') + 1
  const out: Exchange[] = []
  for (const it of items.slice(from)) {
    if (it.kind === 'user' && it.text.trim()) out.push({ prompt: it.text.trim(), answers: [] })
    else if (it.kind === 'assistant' && it.text.trim()) out.at(-1)?.answers.push(it.text.trim())
  }
  return out.filter((e) => e.answers.length)
}

export function forkReport(items: HistoryItem[], words: ForkReportWords, max = FORK_REPORT_MAX_CHARS): string | undefined {
  const blocks = exchangesAfterCarry(items).map(
    (e) => `${words.you}: ${clip(e.prompt, FORK_REPORT_ENTRY_CHARS)}\n${words.agent}: ${clip(e.answers.join('\n\n'), FORK_REPORT_ENTRY_CHARS)}`
  )
  if (!blocks.length) return undefined
  let kept = blocks
  const size = (b: string[]): number => b.reduce((n, s) => n + s.length + 2, words.header.length)
  while (kept.length > 1 && size(kept) > max) kept = kept.slice(1)
  const dropped = blocks.length - kept.length
  return [words.header, ...(dropped ? [words.dropped(dropped)] : []), ...kept].join('\n\n')
}

/** Sessions forked out of `sessionId` into another engine, newest activity first. */
export function forksOf(sessions: readonly Session[], sessionId: string): Session[] {
  return sessions.filter((s) => s.carried?.sessionId === sessionId && !s.archived).sort((a, b) => b.lastActiveAt - a.lastActiveAt)
}
