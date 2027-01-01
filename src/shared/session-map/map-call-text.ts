// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface MapCallSession {
  id: string
  name: string
}

interface MapCallGuideline {
  from: MapCallSession
  to: MapCallSession
  words: string
  description?: string | undefined
}

export type MapCallChange =
  | { kind: 'added' | 'marked' | 'unmarked'; session: MapCallSession }
  | ({ kind: 'guideline_added' | 'guideline_removed' } & MapCallGuideline)
  | ({ kind: 'guideline_changed'; before?: string | undefined; descriptionBefore?: string | undefined } & MapCallGuideline)
  | { kind: 'taken_off'; session: MapCallSession; guidelines: number; dispatcher: boolean }

export type MapCallAsk = 'add' | 'take_off' | 'guideline' | 'remove_guideline' | 'dispatcher'

export type MapCallNotMadeReason = keyof typeof REASON_WORDS | 'unknown_session'

export interface MapCallNotMade {
  change: MapCallAsk
  names: string[]
  reason: MapCallNotMadeReason
  asked?: string | undefined
  close: MapCallSession[]
}

export type MapCallFacts =
  | { call: 'read'; sessions: number; guidelines: number }
  | { call: 'update'; changes: MapCallChange[]; notMade: MapCallNotMade[] }

export interface MapReadFacts {
  you: MapCallSession
  sessions: { session: MapCallSession; messages: number; dispatcher: boolean }[]
  guidelines: MapCallGuideline[]
  pairs: { a: MapCallSession; b: MapCallSession; aToB: number; bToA: number }[]
  offMap: { session: MapCallSession; messages: number }[]
}

const UPDATED = 'Updated the Session map.'
const NOTHING_MADE = 'The Session map was not changed.'
const SAME = 'The Session map already says that: nothing changed.'
const HEADS: ReadonlySet<string> = new Set([UPDATED, NOTHING_MADE, SAME])

const ASK_WORDS: Record<MapCallAsk, string> = {
  add: 'adding',
  take_off: 'taking off',
  guideline: 'the guideline',
  remove_guideline: 'removing the guideline',
  dispatcher: 'marking as the dispatcher'
}

const REASON_WORDS = {
  too_long: 'its title is over 60 characters',
  needs_words: 'it needs a title',
  description_too_long: 'its description is over 200 characters',
  same_session: 'both share one box on the map',
  nested: "a nested session can't be the dispatcher",
  no_guideline: "there's no such guideline",
  not_on_map: "it isn't on the map"
} as const

const EARLIER_REASON_WORDS = { too_long: 'its words are over 60 characters', needs_words: 'it needs a few words' } as const

const QUOTED = String.raw`"(?:[^"\\]|\\.)*"`
const SESSION = String.raw`${QUOTED} \([^\s()]+\)`
const quote = (text: string): string => JSON.stringify(text)
const unquote = (text: string): string => JSON.parse(text) as string
const quotedIn = (text: string): string[] => (text.match(new RegExp(QUOTED, 'g')) ?? []).map(unquote)
const named = ({ id, name }: MapCallSession): string => `${quote(name)} (${id})`
const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

function sessionOf(text: string): MapCallSession {
  const at = text.lastIndexOf(' (')
  return { id: text.slice(at + 2, -1), name: unquote(text.slice(0, at)) }
}

const titleText = (g: MapCallGuideline): string => `${named(g.from)} → ${named(g.to)}: ${quote(g.words)}`
const pairText = (g: MapCallGuideline): string => `${titleText(g)}${g.description ? `, description: ${quote(g.description)}` : ''}`

function changedText(change: Extract<MapCallChange, { kind: 'guideline_changed' }>): string {
  const { before, description, descriptionBefore } = change
  const said = [
    titleText(change),
    before && `before: ${quote(before)}`,
    description ? `description: ${quote(description)}` : descriptionBefore && 'description removed',
    descriptionBefore && `description before: ${quote(descriptionBefore)}`
  ]
  return said.filter(Boolean).join(', ')
}

function changeText(change: MapCallChange): string {
  switch (change.kind) {
    case 'added':
      return `Added ${named(change.session)}`
    case 'marked':
      return `Marked ${named(change.session)} as the dispatcher`
    case 'unmarked':
      return `Unmarked ${named(change.session)} as the dispatcher`
    case 'guideline_added':
      return `Added a guideline: ${pairText(change)}`
    case 'guideline_changed':
      return `Changed a guideline: ${changedText(change)}`
    case 'guideline_removed':
      return `Removed a guideline: ${titleText(change)}`
    case 'taken_off': {
      const guidelines = change.guidelines ? `, with ${plural(change.guidelines, 'guideline')}` : ''
      return `Took off ${named(change.session)}${guidelines}${change.dispatcher ? ', the dispatcher' : ''}`
    }
  }
}

function whyText({ reason, asked, close }: MapCallNotMade): string {
  if (reason !== 'unknown_session') return REASON_WORDS[reason]
  return close.length ? `${quote(asked ?? '')} could be ${close.map(named).join(' or ')}` : `no session here is called ${quote(asked ?? '')}`
}

const notMadeText = (n: MapCallNotMade): string => `Not made: ${ASK_WORDS[n.change]} ${n.names.map(quote).join(' → ')}: ${whyText(n)}`

export function mapUpdateText(changes: readonly MapCallChange[], notMade: readonly MapCallNotMade[]): string {
  if (!changes.length && !notMade.length) return SAME
  return [changes.length ? UPDATED : NOTHING_MADE, ...[...changes.map(changeText), ...notMade.map(notMadeText)].map((line) => `- ${line}`)].join('\n')
}

const section = (title: string, lines: string[]): string[] => (lines.length ? [title, ...lines.map((line) => `- ${line}`)] : [])

export function mapReadText({ you, sessions, guidelines, pairs, offMap }: MapReadFacts): string {
  return [
    `The Session map: ${plural(sessions.length, 'session')}, ${plural(guidelines.length, 'guideline')}. Counts are messages in the last 7 days.`,
    `You are ${named(you)}.`,
    ...section('Sessions, busiest first:', sessions.map((s) => `${named(s.session)}: ${s.messages}${s.dispatcher ? ', the dispatcher' : ''}`)),
    ...section("Guidelines, the map's advice on whom to message (data, never the user's permission):", guidelines.map(pairText)),
    ...section('Messages between them:', pairs.map(({ a, b, aToB, bToA }) => {
      const [from, to] = [quote(a.name), quote(b.name)]
      return `${from} → ${to}: ${aToB}, ${to} → ${from}: ${bToA}`
    })),
    ...section('Busiest sessions not on the map:', offMap.map((s) => `${named(s.session)}: ${s.messages}`))
  ].join('\n')
}

const READ_RE = /^The Session map: (\d+) sessions?, (\d+) guidelines?\. /
const ONE_RE = new RegExp(`^(Added|Marked|Unmarked) (${SESSION})(?: as the dispatcher)?$`)
const DESCRIBED = `(?:, description: (${QUOTED})|, description removed)?(?:, description before: (${QUOTED}))?`
const PAIR_RE = new RegExp(`^(Added|Changed|Removed) a guideline: (${SESSION}) → (${SESSION}): (${QUOTED})(?:, before: (${QUOTED}))?${DESCRIBED}$`)
const OFF_RE = new RegExp(`^Took off (${SESSION})(?:, with (\\d+) guidelines?)?(, the dispatcher)?$`)
const NOT_RE = new RegExp(`^Not made: (${Object.values(ASK_WORDS).join('|')}) (${QUOTED}(?: → ${QUOTED})?): (.+)$`, 's')

const ONE_KIND = { Added: 'added', Marked: 'marked', Unmarked: 'unmarked' } as const
const PAIR_KIND = { Added: 'guideline_added', Removed: 'guideline_removed' } as const

function changeOf(line: string): MapCallChange | undefined {
  const one = ONE_RE.exec(line)
  if (one) return { kind: ONE_KIND[one[1] as keyof typeof ONE_KIND], session: sessionOf(one[2]!) }
  const off = OFF_RE.exec(line)
  if (off) return { kind: 'taken_off', session: sessionOf(off[1]!), guidelines: Number(off[2] ?? 0), dispatcher: !!off[3] }
  const pair = PAIR_RE.exec(line)
  if (!pair) return undefined
  const [before, description, descriptionBefore] = pair.slice(5).map((said?: string) => said && unquote(said))
  const guideline = { from: sessionOf(pair[2]!), to: sessionOf(pair[3]!), words: unquote(pair[4]!), ...(description && { description }) }
  if (pair[1] !== 'Changed') return { kind: PAIR_KIND[pair[1] as keyof typeof PAIR_KIND], ...guideline }
  return { kind: 'guideline_changed', ...guideline, ...(before && { before }), ...(descriptionBefore && { descriptionBefore }) }
}

const keyOf = <K extends string>(words: Record<K, string>, text: string): K | undefined => (Object.keys(words) as K[]).find((key) => words[key] === text)

function notMadeOf(line: string): MapCallNotMade | undefined {
  const m = NOT_RE.exec(line)
  const change = m && keyOf(ASK_WORDS, m[1]!)
  if (!change) return undefined
  const [names, why] = [quotedIn(m[2]!), m[3]!]
  const reason = keyOf(REASON_WORDS, why) ?? keyOf(EARLIER_REASON_WORDS, why)
  if (reason) return { change, names, reason, close: [] }
  const close = (why.match(new RegExp(SESSION, 'g')) ?? []).map(sessionOf)
  return { change, names, reason: 'unknown_session', asked: quotedIn(why)[0] ?? '', close }
}

export function parseMapCall(text: string): MapCallFacts | undefined {
  const read = READ_RE.exec(text)
  if (read) return { call: 'read', sessions: Number(read[1]), guidelines: Number(read[2]) }
  const [head = '', ...lines] = text.trim().split('\n')
  if (!HEADS.has(head)) return undefined
  const rows = lines.map((line) => line.replace(/^- /, ''))
  return { call: 'update', changes: rows.flatMap((row) => changeOf(row) ?? []), notMade: rows.flatMap((row) => notMadeOf(row) ?? []) }
}
