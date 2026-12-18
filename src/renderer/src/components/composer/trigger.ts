// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const SLASH_RE = /^\/(\S*)$/
/** A slash after a space mid-sentence: offers skills and agents, never commands that run. */
const INLINE_SLASH_RE = /\s\/([^\s/]*)$/
const AT_RE = /(^|\s)@([^\s]*)$/
const HASH_RE = /(^|\s)#([^\s]*)$/
const DOLLAR_RE = /(^|\s)\$([^\s]*)$/

export type Trigger =
  | { kind: 'slash'; query: string; inline?: boolean }
  | { kind: 'session'; query: string }
  | { kind: 'at'; query: string }
  | { kind: 'terminal'; query: string }

function foldSigils(text: string): string {
  return text.replace(/[^\x00-\x7f]/g, (c) => {
    const n = c.normalize('NFKC')
    return n.length === 1 && '/@#$'.includes(n) ? n : c
  })
}

export function matchTrigger(typed: string): Trigger | null {
  const before = foldSigils(typed)
  const slash = SLASH_RE.exec(before)
  if (slash) return { kind: 'slash', query: slash[1] ?? '' }
  const inline = INLINE_SLASH_RE.exec(before)
  if (inline) return { kind: 'slash', query: inline[1] ?? '', inline: true }
  const hash = HASH_RE.exec(before)
  if (hash) return { kind: 'session', query: hash[2] ?? '' }
  const at = AT_RE.exec(before)
  if (at) return { kind: 'at', query: at[2] ?? '' }
  const dollar = DOLLAR_RE.exec(before)
  if (dollar) return { kind: 'terminal', query: dollar[2] ?? '' }
  return null
}
