// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionMapTarget } from '@shared/protocol'
import type { MapCallChange, MapCallFacts, MapCallNotMade, MapCallSession } from '@shared/session-map/map-call-text'

export type MapUpdateFacts = Extract<MapCallFacts, { call: 'update' }>
export type MapGuidelineChange = Extract<MapCallChange, { words: string }>

type OtherChange = { kind: 'marked' | 'unmarked'; session: MapCallSession } | MapGuidelineChange | Extract<MapCallChange, { kind: 'taken_off' }>

export type MapRowLine =
  | { kind: 'added'; sessions: MapCallSession[] }
  | OtherChange
  | { kind: 'not_made'; notMade: MapCallNotMade }

const isOther = (change: MapCallChange): change is OtherChange => change.kind !== 'added'
export const isGuideline = (change: MapCallChange | MapRowLine): change is MapGuidelineChange => 'words' in change

export function mapRowLines({ changes, notMade }: MapUpdateFacts): MapRowLine[] {
  const added = changes.flatMap((c) => (c.kind === 'added' ? [c.session] : []))
  return [
    ...(added.length ? [{ kind: 'added' as const, sessions: added }] : []),
    ...changes.filter(isOther),
    ...notMade.map((one) => ({ kind: 'not_made' as const, notMade: one }))
  ]
}

export interface MapRowNote {
  readonly said: 'before' | 'description' | 'removed'
  readonly text: string
}

export function guidelineNotes(change: MapGuidelineChange): MapRowNote[] {
  const { description: text } = change
  const now: MapRowNote[] = text ? [{ said: 'description', text }] : []
  if (change.kind !== 'guideline_changed') return now
  const was = (old: string | undefined): MapRowNote[] => (old ? [{ said: 'before', text: old }] : [])
  const removed: MapRowNote[] = !text && change.descriptionBefore ? [{ said: 'removed', text: '' }] : []
  return [...was(change.before), ...now, ...removed, ...was(change.descriptionBefore)]
}

export function onlyGuideline({ changes: [only, ...rest], notMade }: MapUpdateFacts): MapGuidelineChange | undefined {
  return only && !rest.length && !notMade.length && isGuideline(only) ? only : undefined
}

export function mapRowOpens(facts: MapUpdateFacts): boolean {
  const only = onlyGuideline(facts)
  return only ? guidelineNotes(only).length > 0 : facts.changes.length > 1 || facts.notMade.length > 0
}

const boxesOf = (change: MapCallChange): string[] => (isGuideline(change) ? [change.from.id, change.to.id] : [change.session.id])

export const pairTarget = ({ from, to }: MapGuidelineChange): SessionMapTarget => ({ kind: 'pair', a: from.id, b: to.id })

export function mapRowTarget(changes: readonly MapCallChange[], by: string): SessionMapTarget {
  const [only] = changes
  if (changes.length === 1 && only && isGuideline(only) && only.kind !== 'guideline_removed') return pairTarget(only)
  return {
    kind: 'changes',
    by,
    changes: changes.length,
    sessionIds: [...new Set(changes.flatMap(boxesOf))],
    pairs: changes.filter(isGuideline).map(({ from, to }) => [from.id, to.id])
  }
}
