// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AsideAsk,
  AsideExchange,
  AsideLookup,
  AsideMessageRef,
  AsideRecord,
  AsideScope
} from '@shared/protocol'
import type { Aside, AsideEntry, AsideQuote, AsideState } from './aside-types'
import type { ThreadItem } from './thread-types'
import { quoted } from '../components/lib/user-wire'

export const EXPLAIN_SIMPLY_PROMPT = 'What does this say, in plain terms?'
const OPENING_CAP = 800

export const CLOSED_ASIDES: AsideState = { at: null, list: [], loaded: false, page: { at: 'list' }, draft: '', draftImages: [], deletedTokens: 0 }

export const userTurns = (items: ThreadItem[] | undefined): number =>
  items?.filter((it) => it.role === 'user' && !it.steeredIn).length ?? 0

export const messageRef = (id: string | undefined, text: string): AsideMessageRef => ({
  id,
  opening: text.trim().slice(0, OPENING_CAP)
})

export function scopeFor(turns: number, quote: AsideQuote | undefined): AsideScope {
  if (quote?.message) return { kind: 'message', message: quote.message, quote: quote.text }
  return turns === 0 ? { kind: 'before-first-turn' } : { kind: 'session' }
}

export const createAside = (id: string, scope: AsideScope, now: number, simple: boolean): Aside =>
  withSimple({ id, scope, startedAt: now, lastAskedAt: now, exchanges: [] }, simple)

export function withSimple(aside: Aside, on: boolean): Aside {
  const { simple: _, ...rest } = aside
  return on ? { ...rest, simple: true } : rest
}

function refOf(aside: Aside): string | undefined {
  const { scope } = aside
  if (scope.kind === 'explain') return scope.message.opening || undefined
  if (scope.kind === 'message') return scope.quote ? quoted(scope.quote) : scope.message.opening
  const quote = aside.exchanges[0]?.quote
  return quote && quoted(quote)
}

const asked = (x: AsideEntry, first: boolean): string =>
  x.quote && !first ? `${quoted(x.quote)}\n\n${x.question}` : x.question

const history = (entries: AsideEntry[]): AsideExchange[] =>
  entries.flatMap((x, i) => (x.answer ? [{ question: asked(x, i === 0), response: x.answer, ...(x.images ? { images: x.images } : {}) }] : []))

export function askOf(aside: Aside, entry: AsideEntry, askId: string): AsideAsk {
  const before = aside.exchanges.slice(0, aside.exchanges.indexOf(entry))
  const past = history(before)
  return {
    asideId: aside.id,
    askId,
    question: asked(entry, before.length === 0),
    ...(entry.images ? { images: entry.images } : {}),
    ref: refOf(aside),
    kind: aside.scope.kind === 'explain' ? 'digest' : undefined,
    ...(past.length ? { history: past } : {}),
    ...(aside.simple ? { simple: true } : {})
  }
}

export function toRecord(aside: Aside): AsideRecord {
  const exchanges = aside.exchanges.map(({ askId: _a, askedAt: _t, partial: _p, spent: _s, ...kept }) => kept)
  return { ...aside, exchanges }
}

export const inFlight = (aside: Aside | undefined): AsideEntry | undefined => aside?.exchanges.find((x) => x.askId)

export const waitingLookup = (aside: Aside | undefined): AsideLookup | undefined =>
  inFlight(aside)?.lookups.find((l) => l.state === 'asking')

export function upsertLookup(lookups: AsideLookup[], lookup: AsideLookup): AsideLookup[] {
  const at = lookups.findIndex((l) => l.id === lookup.id)
  return at < 0 ? [...lookups, lookup] : lookups.map((l, i) => (i === at ? lookup : l))
}

export function declineWaiting(entry: AsideEntry): AsideEntry {
  if (!entry.lookups.some((l) => l.state === 'asking')) return entry
  return { ...entry, lookups: entry.lookups.map((l) => (l.state === 'asking' ? { ...l, state: 'declined' } : l)) }
}

export const findAside = (st: AsideState | undefined, id: string | undefined): Aside | undefined =>
  id === undefined ? undefined : st?.list.find((a) => a.id === id)

export const byActivity = (list: Aside[]): Aside[] => [...list].sort((a, b) => b.lastAskedAt - a.lastAskedAt)

export function mergeLoaded(records: AsideRecord[], list: Aside[]): Aside[] {
  const here = new Set(list.map((a) => a.id))
  return [...records.filter((r) => !here.has(r.id)), ...list]
}
