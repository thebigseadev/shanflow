// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionMap, SessionMapAuthor, SessionMapBox, SessionMapCommand, SessionMapGuideline, SessionMapRefusalReason } from '../protocol'
import { mapWith, type BoxOf } from './map-family'
import { GUIDELINE_DESCRIPTION_MAX_CHARS, GUIDELINE_MAX_CHARS } from './map-limits'

export type SessionMapContent = Omit<SessionMap, 'undoSteps'>
export type SessionMapRuling = SessionMapContent | { refused: SessionMapRefusalReason }

export interface SessionMapRuleContext {
  readonly by: SessionMapAuthor
  readonly at: number
  readonly boxOf: BoxOf
}

export interface GuidelineSaid {
  readonly words: string
  readonly description: string
}

type Command<Op extends SessionMapCommand['op']> = Extract<SessionMapCommand, { op: Op }>

export const EMPTY_SESSION_MAP: SessionMapContent = { boxes: [], guidelines: [], dispatcher: null }

export const isMapRefusal = (ruling: SessionMapRuling): ruling is { refused: SessionMapRefusalReason } => 'refused' in ruling

const oneLine = (raw: string): string => raw.replace(/\s+/g, ' ').trim()

export const guidelineLength = (raw: string): number => [...oneLine(raw)].length

export function guidelineRefusal({ words, description }: GuidelineSaid): 'needs_words' | 'too_long' | 'description_too_long' | undefined {
  const length = guidelineLength(words)
  if (length === 0) return 'needs_words'
  if (length > GUIDELINE_MAX_CHARS) return 'too_long'
  return guidelineLength(description) > GUIDELINE_DESCRIPTION_MAX_CHARS ? 'description_too_long' : undefined
}

export const saysTheSame = ({ words, description = '' }: SessionMapGuideline, said: GuidelineSaid): boolean =>
  words === oneLine(said.words) && description === oneLine(said.description)

export const isOnMap = (map: Pick<SessionMap, 'boxes'>, sessionId: string): boolean => map.boxes.some((b) => b.sessionId === sessionId)

export function applyMapCommand(map: SessionMapContent, command: SessionMapCommand, context: SessionMapRuleContext): SessionMapRuling {
  switch (command.op) {
    case 'place':
      return place(map, command, context.boxOf)
    case 'take_off':
      return isOnMap(map, command.sessionId) ? mapWith(map, (id) => id !== command.sessionId) : { refused: 'no_such_session' }
    case 'guide':
      return guide(map, command, context)
    case 'unguide':
      return unguide(map, command)
    case 'mark_dispatcher':
      return mark(map, command, context.boxOf)
  }
}

function notABox(sessionId: string, boxOf: BoxOf): SessionMapRefusalReason | undefined {
  const box = boxOf.get(sessionId)
  if (box === undefined) return 'no_such_session'
  return box === sessionId ? undefined : 'nested'
}

function notShown(map: SessionMapContent, sessionId: string, boxOf: BoxOf): SessionMapRefusalReason | undefined {
  return notABox(sessionId, boxOf) ?? (isOnMap(map, sessionId) ? undefined : 'no_such_session')
}

function place(map: SessionMapContent, { boxes }: Command<'place'>, boxOf: BoxOf): SessionMapRuling {
  const placed = new Map<string, SessionMapBox>(map.boxes.map((b) => [b.sessionId, b]))
  for (const box of boxes) {
    const refused = notABox(box.sessionId, boxOf)
    if (refused) return { refused }
    placed.set(box.sessionId, box)
  }
  return boxes.length === 0 ? map : { ...map, boxes: [...placed.values()] }
}

function guide(map: SessionMapContent, command: Command<'guide'>, { by, at, boxOf }: SessionMapRuleContext): SessionMapRuling {
  const { from, to } = command
  const old = map.guidelines.find((g) => g.from === from && g.to === to)
  const said = { words: command.words ?? old?.words ?? '', description: command.description ?? old?.description ?? '' }
  const refused = guidelineRefusal(said) ?? (from === to ? 'same_session' : undefined) ?? notShown(map, from, boxOf) ?? notShown(map, to, boxOf)
  if (refused) return { refused }
  if (old && saysTheSame(old, said)) return map
  const description = oneLine(said.description)
  const written = { from, to, words: oneLine(said.words), ...(description && { description }), madeAt: old?.madeAt ?? at, by, saidAt: at }
  return { ...map, guidelines: old ? map.guidelines.map((g) => (g === old ? written : g)) : [...map.guidelines, written] }
}

function unguide(map: SessionMapContent, { from, to }: Command<'unguide'>): SessionMapContent {
  const guidelines = map.guidelines.filter((g) => g.from !== from || g.to !== to)
  return guidelines.length === map.guidelines.length ? map : { ...map, guidelines }
}

function mark(map: SessionMapContent, { sessionId }: Command<'mark_dispatcher'>, boxOf: BoxOf): SessionMapRuling {
  if (sessionId === map.dispatcher) return map
  const refused = sessionId === null ? undefined : notShown(map, sessionId, boxOf)
  return refused ? { refused } : { ...map, dispatcher: sessionId }
}
