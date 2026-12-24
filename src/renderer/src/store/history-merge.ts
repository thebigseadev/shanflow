// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ThreadItem, ThreadNotice } from './types'
import { keepShownIds, keepUnchanged } from './thread-reconcile'

export const TRANSCRIPT_ROLES = new Set<ThreadItem['role']>([
  'user',
  'wake',
  'assistant',
  'notice',
  'action',
  'plan',
  'planRecord',
  'thinking',
  'carried'
])

const TRANSCRIPT_NOTICES = new Set<ThreadNotice['kind']>(['failed', 'stopped'])

export function isLiveOnly(it: ThreadItem): boolean {
  if (it.role === 'nestRecord') return it.record.kind === 'report-waits'
  if (it.role === 'notice')
    return !TRANSCRIPT_NOTICES.has(it.notice.kind) || (it.notice.kind === 'failed' && it.notice.failure === 'engine')
  if (!TRANSCRIPT_ROLES.has(it.role)) return true
  return it.role === 'user' && !!it.failed
}

const roleId = (it: ThreadItem): string => `${it.role} ${it.id}`

const isOpenCard = (it: ThreadItem): boolean =>
  !TRANSCRIPT_ROLES.has(it.role) && 'status' in it && it.status === 'pending'

function carryOpenCards(prev: ThreadItem[], next: ThreadItem[], upTo: number): ThreadItem[] {
  const out = [...next]
  let carried = false
  prev.slice(0, upTo).forEach((it, i) => {
    if (!isOpenCard(it) || out.some((m) => m.id === it.id)) return
    const anchor = prev.slice(0, i).findLast((p) => out.some((m) => m.id === p.id))
    out.splice(anchor ? out.findIndex((m) => m.id === anchor.id) + 1 : out.length, 0, it)
    carried = true
  })
  return carried ? out : next
}

export function reconcile(prev: ThreadItem[], read: ThreadItem[]): ThreadItem[] {
  let tailStart = prev.length
  while (tailStart > 0 && isLiveOnly(prev[tailStart - 1]!)) tailStart--
  const kept = keepShownIds(prev, read, isLiveOnly)
  const shown = new Set(kept.map(roleId))
  const recorded = new Set(kept.flatMap((it) => (it.role === 'action' && it.sent?.sendId) || []))
  const carriedTail = prev
    .slice(tailStart)
    .filter((it) => !shown.has(roleId(it)) && !(it.role === 'sent' && recorded.has(it.sendId)))
  return keepUnchanged([...carryOpenCards(prev, kept, tailStart), ...carriedTail], prev)
}


const ownTurnEnded = new Set<string>()

export const noteOwnTurnEnd = (sid: string): void => void ownTurnEnded.add(sid)

export const takeOwnTurnEnd = (sid: string): boolean => ownTurnEnded.delete(sid)

const samePrompt = (a: ThreadItem, b: ThreadItem): boolean =>
  a.role === 'user' &&
  b.role === 'user' &&
  ((!!a.checkpointUuid && a.checkpointUuid === b.checkpointUuid) || (!!a.promptId && a.promptId === b.promptId))

export interface TailSplice {
  kept: ThreadItem[]
  shown: ThreadItem[]
  read: ThreadItem[]
}

export function tailSplice(prev: ThreadItem[], tail: ThreadItem[]): TailSplice | undefined {
  for (let p = prev.length - 1; p >= 0; p--) {
    const it = prev[p]!
    if (it.role !== 'user' || (!it.promptId && !it.checkpointUuid)) continue
    const t = tail.findIndex((r) => samePrompt(it, r))
    return t < 0 ? undefined : { kept: prev.slice(0, p), shown: prev.slice(p), read: tail.slice(t) }
  }
  return undefined
}
