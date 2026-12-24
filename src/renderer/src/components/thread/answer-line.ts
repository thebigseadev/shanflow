// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ThreadItem } from '../../store/types'
import { subAgentParentId } from './units'

const NOT_A_STEP = new Set<ThreadItem['role']>(['assistant', 'notice', 'thinking', 'user', 'note', 'scope', 'rewound'])

const MAX_CUTS = 3

export interface FoldPoint {
  id: string
  seg: number
  after?: string | undefined
  last: boolean
}

const isAnswerCard = (it: ThreadItem): boolean =>
  it.role === 'question' && it.status === 'answered' && Array.isArray(it.answers)

const settledGate = (it: ThreadItem): boolean => it.role === 'permission' && it.status !== 'pending'

function messageStart(top: ThreadItem[], end: number, isNotice: (it: ThreadItem) => boolean): number {
  let start = end
  const message = (it: ThreadItem): boolean => it.role === 'assistant' && !isNotice(it)
  while (start > 0 && (message(top[start - 1]!) || (settledGate(top[start - 1]!) && start < end))) start--
  while (start < end && settledGate(top[start]!)) start++
  return start
}

const hasStep = (items: ThreadItem[]): boolean => items.some((it) => !NOT_A_STEP.has(it.role))

export const waitsOnUser = (it: ThreadItem): boolean =>
  'status' in it && it.status === 'pending' && !(it.role === 'question' && it.async)

export function foldPoints(
  items: ThreadItem[],
  trailing: ThreadItem[],
  isNotice: (it: ThreadItem) => boolean,
  waiting = false
): FoldPoint[] {
  const top = items.filter((it) => !subAgentParentId(it))
  const cuts = top.flatMap((it, i) => (isAnswerCard(it) ? [i] : [])).slice(0, MAX_CUTS)
  const points: FoldPoint[] = []
  const folds = (work: ThreadItem[]): boolean => hasStep(work) && !(waiting && work.some(waitsOnUser))
  let from = 0
  let after: string | undefined
  cuts.forEach((cut, seg) => {
    const start = messageStart(top, cut, isNotice)
    if (folds(top.slice(from, start))) points.push({ id: top[start]!.id, seg, after, last: false })
    from = cut + 1
    after = top[cut]!.id
  })
  if (trailing.length > 0) return points
  const start = messageStart(top, top.length, isNotice)
  if (start < top.length && folds(top.slice(from, start)))
    points.push({ id: top[start]!.id, seg: cuts.length, after, last: true })
  return points
}
