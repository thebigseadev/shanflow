// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionMapCallNote, SessionMapGuideline } from '../protocol'
import { isOnMap, type SessionMapContent } from './map-rules'

export interface SessionMapDiff {
  readonly added: string[]
  readonly dispatcher?: { readonly was: string | null; readonly now: string | null } | undefined
  readonly guided: SessionMapGuideline[]
  readonly reworded: { readonly guideline: SessionMapGuideline; readonly before: SessionMapGuideline }[]
  readonly unguided: SessionMapGuideline[]
  readonly takenOff: string[]
}

const standingIn = (map: SessionMapContent, { from, to }: SessionMapGuideline): SessionMapGuideline | undefined =>
  map.guidelines.find((g) => g.from === from && g.to === to)

export function mapDiff(before: SessionMapContent, after: SessionMapContent): SessionMapDiff {
  const { dispatcher: was } = before
  const { dispatcher: now } = after
  const wentWithIts = was !== null && now === null && !isOnMap(after, was)
  return {
    added: after.boxes.filter((b) => !isOnMap(before, b.sessionId)).map((b) => b.sessionId),
    ...(was !== now && !wentWithIts ? { dispatcher: { was, now } } : {}),
    guided: after.guidelines.filter((g) => !standingIn(before, g)),
    reworded: after.guidelines.flatMap((guideline) => {
      const old = standingIn(before, guideline)
      return !old || (old.words === guideline.words && old.description === guideline.description) ? [] : [{ guideline, before: old }]
    }),
    unguided: before.guidelines.filter((g) => !standingIn(after, g) && isOnMap(after, g.from) && isOnMap(after, g.to)),
    takenOff: before.boxes.filter((b) => !isOnMap(after, b.sessionId)).map((b) => b.sessionId)
  }
}

export const mapChangeCount = ({ added, dispatcher, guided, reworded, unguided, takenOff }: SessionMapDiff): number =>
  added.length + (dispatcher ? 1 : 0) + guided.length + reworded.length + unguided.length + takenOff.length

export function mapCallNote(by: string, diff: SessionMapDiff): SessionMapCallNote {
  const { added, dispatcher, guided, reworded, unguided, takenOff } = diff
  const pairs = [...guided, ...reworded.map((r) => r.guideline), ...unguided].map(({ from, to }): [string, string] => [from, to])
  const marked = dispatcher?.now ?? dispatcher?.was
  return { by, changes: mapChangeCount(diff), sessionIds: [...new Set([...added, ...(marked ? [marked] : []), ...pairs.flat(), ...takenOff])], pairs }
}
