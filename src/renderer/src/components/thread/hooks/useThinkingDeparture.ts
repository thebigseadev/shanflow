// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ThinkingDisplay } from '@shared/protocol'
import type { ThreadItem } from '../../../store'
import { withoutHiddenThinking } from '../blocks'
import { subAgentParentId, type ThinkingTest } from '../units'

export const THINK_ERASE_MS = 800
export const THINK_CLOSE_MS = 300
const DROP_MS = THINK_ERASE_MS + THINK_CLOSE_MS + 50
const THINK_SWAP_ERASE_MS = 400
const SWAP_DROP_MS = THINK_SWAP_ERASE_MS + 50

export type Departure = 'park' | 'swap' | 'flow'
export type Departures = Record<string, Departure>
type Claims = Record<string, boolean>

const NONE: Departures = {}

export const DepartureContext = createContext(NONE)

export function useDeparture(id: string): Departure | undefined {
  return useContext(DepartureContext)[id]
}

const NO_IDS: ReadonlySet<string> = new Set()

export const CoveredContext = createContext(NO_IDS)

export function useCoveredBySwap(id: string): boolean {
  return useContext(CoveredContext).has(id)
}

const swept = new Set<string>()
export const wasSwept = (id: string): boolean => swept.has(id)
export const clearSwept = (id: string): void => {
  swept.delete(id)
}

const topLevelOf = (items: ThreadItem[]): ThreadItem[] => items.filter((it) => !subAgentParentId(it))

function trackDepartures(
  held: Departures,
  gone: Set<string>,
  shown: Set<string>,
  how: (id: string) => Departure
): Departures {
  let next = held
  const edit = (): Departures => (next === held ? (next = { ...held }) : next)
  for (const id of gone) if (!shown.has(id) && !(id in held)) edit()[id] = how(id)
  for (const id of Object.keys(held)) if (shown.has(id)) delete edit()[id]
  return next
}

function openWithTheThoughtBefore(items: ThreadItem[], claims: Claims): Claims {
  let next = claims
  let prev: ThreadItem | undefined
  for (const it of items) {
    const joins = it.role === 'thinking' && prev?.role === 'thinking' && it.parentId === prev.parentId
    if (joins && next[prev!.id] && next[it.id] === undefined) next = { ...next, [it.id]: true }
    prev = it
  }
  return next
}

function parkedAtOpen(end: ThreadItem | undefined, claims: Claims): Departures {
  return end?.role === 'thinking' && !end.streaming && claims[end.id] === undefined ? { [end.id]: 'park' } : NONE
}

function repark(held: Departures, items: ThreadItem[], liveEnd: string | undefined, claims: Claims): Departures {
  const left = Object.keys(held).filter((id) => held[id] === 'park' && id !== liveEnd)
  if (!left.length) return held
  const next = { ...held }
  const top = topLevelOf(items)
  for (const id of left) {
    const after = top[top.findIndex((it) => it.id === id) + 1]
    if (after?.role !== 'thinking') next[id] = 'swap'
    else {
      delete next[id]
      if (after.id === liveEnd) Object.assign(next, parkedAtOpen(after, claims))
    }
  }
  return next
}

export function useHiddenThinking(
  items: ThreadItem[],
  posture: ThinkingDisplay,
  ownClaims: Claims,
  streaming: boolean
): { items: ThreadItem[]; departures: Departures; covered: ReadonlySet<string>; tucked: ThinkingTest | undefined } {
  const claims = openWithTheThoughtBefore(items, ownClaims)
  const tucked = posture === 'hidden' ? (it: ThreadItem) => claims[it.id] !== true : undefined
  const bare = posture === 'hidden' ? withoutHiddenThinking(items, claims) : items
  const end = streaming ? items.findLast((it) => !subAgentParentId(it)) : undefined
  const [held, setHeld] = useState(() => (posture === 'hidden' ? parkedAtOpen(end, claims) : NONE))
  const [seen, setSeen] = useState({ key: '', ids: new Set<string>(), end: end?.id })

  const nowIds = new Set<string>()
  for (const it of bare) if (it.role === 'thinking') nowIds.add(it.id)
  const nowKey = [...nowIds].join('\n')
  let next = held
  if (nowKey !== seen.key || end?.id !== seen.end) {
    setSeen({ key: nowKey, ids: nowIds, end: end?.id })
    next = trackDepartures(held, seen.ids, nowIds, (id) => (id === seen.end && claims[id] !== false ? 'park' : 'flow'))
  }
  next = repark(next, items, end?.id, claims)
  if (next !== held) setHeld(next)

  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const timers = timersRef.current
    for (const [id, mode] of Object.entries(held)) {
      if (mode === 'park' || timers.has(id)) continue
      swept.add(id)
      const t = setTimeout(() => {
        timers.delete(id)
        setHeld((h) => {
          const rest = { ...h }
          delete rest[id]
          return rest
        })
      }, mode === 'swap' ? SWAP_DROP_MS : DROP_MS)
      timers.set(id, t)
    }
    for (const [id, t] of timers) {
      if (held[id] === undefined || held[id] === 'park') {
        clearTimeout(t)
        timers.delete(id)
      }
    }
  }, [held])
  useEffect(() => {
    seen.ids.forEach(clearSwept)
  }, [seen])
  useEffect(() => {
    const timers = timersRef.current
    return () => timers.forEach(clearTimeout)
  }, [])

  const swaps = Object.keys(next).filter((id) => next[id] === 'swap')
  const top = swaps.length ? topLevelOf(items) : []
  const coveredKey = swaps
    .map((id) => top.findIndex((it) => it.id === id))
    .filter((at) => at >= 0 && top[at + 1]?.role === 'assistant')
    .map((at) => top[at + 1]!.id)
    .join('\n')
  const covered = useMemo(
    () => (coveredKey ? new Set(coveredKey.split('\n')) : NO_IDS),
    [coveredKey]
  )

  const ids = Object.keys(next)
  if (posture !== 'hidden' || !ids.length) return { items: bare, departures: next, covered, tucked }
  const heldSet = new Set(ids)
  const kept = items.filter(
    (it) => it.role !== 'thinking' || it.streaming || claims[it.id] === true || heldSet.has(it.id)
  )
  return { items: kept, departures: next, covered, tucked }
}
