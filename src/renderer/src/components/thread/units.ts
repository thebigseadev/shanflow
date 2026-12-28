// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionCard, ActionKind } from '@shared/protocol'
import { isCodeReview, isSessionStart } from '@shared/tool-kind'
import type { ThreadItem } from '../../store'

export type ActionItem = Extract<ThreadItem, { role: 'action' }>
type ThinkingItem = Extract<ThreadItem, { role: 'thinking' }>
export type ThinkingLine = ThinkingItem & { also?: string[] }

function mergeThinking(prev: ThinkingLine, cur: ThinkingItem): ThinkingLine {
  const text = prev.text && cur.text ? `${prev.text}\n\n${cur.text}` : prev.text || cur.text
  const durationMs = (prev.durationMs ?? 0) + (cur.durationMs ?? 0) || undefined
  const tokens = cur.tokens ?? prev.tokens
  return {
    id: prev.id,
    also: [...(prev.also ?? []), cur.id],
    role: 'thinking',
    text,
    ...(durationMs !== undefined ? { durationMs } : {}),
    ...(tokens !== undefined ? { tokens } : {}),
    ...(prev.parentId !== undefined ? { parentId: prev.parentId } : {}),
    ...(prev.streaming || cur.streaming ? { streaming: true } : {}),
    ...(cur.endedAt !== undefined ? { endedAt: cur.endedAt } : {})
  }
}

export function coalesceThinking(items: ThreadItem[]): ThreadItem[] {
  const out: ThreadItem[] = []
  let merged = false
  for (const it of items) {
    const prev = out[out.length - 1]
    if (
      it.role === 'thinking' &&
      prev &&
      prev.role === 'thinking' &&
      (prev.parentId ?? undefined) === (it.parentId ?? undefined)
    ) {
      out[out.length - 1] = mergeThinking(prev, it)
      merged = true
    } else {
      out.push(it)
    }
  }
  return merged ? out : items
}

export type GroupMember = ActionItem | ThinkingItem
export type WakeItem = Extract<ThreadItem, { role: 'wake' }>

export type Unit =
  | { kind: 'item'; item: ThreadItem; grouped?: true }
  | { kind: 'group'; items: GroupMember[]; wake?: WakeItem; still?: true }
  | { kind: 'editRollup'; path: string; items: ActionItem[] }
  | { kind: 'wake'; item: WakeItem }

const GROUPABLE_KINDS = new Set<ActionKind>(['read', 'search', 'web', 'bash', 'skill'])
const MUTATION_KINDS = new Set<ActionKind>(['edit', 'write'])
const MCP_TOOL = /^mcp__(.+?)__(.+)$/

export function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

export function mcpServer(card: ActionCard): string | undefined {
  if (card.kind !== 'other' || !card.tool) return undefined
  return MCP_TOOL.exec(card.tool)?.[1]
}

function isMutationItem(it: ThreadItem | undefined): it is ActionItem {
  return !!it && it.role === 'action' && MUTATION_KINDS.has(it.card.kind)
}

function mutationPath(it: ThreadItem): string | undefined {
  return it.role === 'action' && (it.card.kind === 'edit' || it.card.kind === 'write')
    ? it.card.subtitle
    : undefined
}

function isPendingMutation(it: ThreadItem): boolean {
  return (
    it.role === 'action' &&
    (it.card.kind === 'edit' || it.card.kind === 'write') &&
    it.card.status === 'running' &&
    !it.card.subtitle
  )
}

export type StretchEnd = 'live' | 'open' | 'closed'
export type ThinkingTest = (it: ThinkingItem) => boolean

export function toUnits(items: ThreadItem[], end?: StretchEnd, tucked?: ThinkingTest, opened?: ThinkingTest): Unit[] {
  const units: Unit[] = []
  let run: GroupMember[] = []
  let lead: ThinkingItem[] = []
  let wake: WakeItem | undefined

  const lastAction = (): ActionItem | undefined => {
    for (let i = run.length - 1; i >= 0; i--) {
      const m = run[i]!
      if (m.role === 'action') return m
    }
    return undefined
  }
  const placeRun = (last: boolean, cut: boolean): void => {
    const actions = run.filter(isAction)
    if (wake && actions.length && (last || cut) && end === 'live') return pushWoken(units, splitRun(run, last, tucked), wake)
    if (wake) units.push({ kind: 'wake', item: wake })
    if (actions.length <= 1) for (const m of run) units.push({ kind: 'item', item: m })
    else if (!end) pushRunUnits(units, run)
    else pushStretch(units, run, last && end !== 'closed', tucked)
  }
  const flushRun = (last = false, cut = false) => {
    placeRun(last, cut)
    wake = undefined
    run = []
  }
  const placeWake = (it: WakeItem) => {
    for (const t of it.tasks)
      if (t.status === 'failed') units.push({ kind: 'wake', item: { ...it, id: `${it.id}:${t.taskId}`, tasks: [t] } })
    const rest = it.tasks.filter((t) => t.status !== 'failed')
    if (rest.length) wake = rest.length === it.tasks.length ? it : { ...it, tasks: rest }
  }
  const flushLead = () => {
    for (const t of lead) units.push({ kind: 'item', item: t })
    lead = []
  }
  const placeThinking = (it: ThinkingItem) => {
    if (opened?.(it)) flushRun(false, true)
    if (run.length || wake) run.push(it)
    else if (!it.streaming) lead.push(it)
    else {
      flushLead()
      units.push({ kind: 'item', item: it })
    }
  }

  const joins = (it: ThreadItem): boolean => {
    if (it.role !== 'action') return false
    if (GROUPABLE_KINDS.has(it.card.kind)) return true
    if (isSessionStart(it.card.tool) || isCodeReview(it.card.tool)) return false
    if (it.card.kind === 'other') return it.card.seat !== 'own' && it.card.seat !== 'image'
    if (!MUTATION_KINDS.has(it.card.kind)) return false
    return !!it.card.subtitle || it.card.status === 'running' || isMutationItem(lastAction())
  }

  for (const it of items) {
    if (it.role === 'thinking') {
      placeThinking(it)
      continue
    }
    if (it.role === 'wake') {
      flushRun()
      flushLead()
      placeWake(it)
      continue
    }
    if (joins(it)) {
      run.push(...lead, it as ActionItem)
      lead = []
      continue
    }
    flushRun()
    flushLead()
    units.push({ kind: 'item', item: it })
  }
  flushRun(true)
  flushLead()
  return units
}

const isAction = (m: GroupMember): m is ActionItem => m.role === 'action'

interface SplitRun {
  rest: GroupMember[]
  under: GroupMember[]
}

function splitRun(run: GroupMember[], open: boolean, tucked?: ThinkingTest): SplitRun {
  const leaves = (m: GroupMember): boolean => !isAction(m) && !!tucked?.(m)
  let at = open ? run.length - 1 : run.length
  while (at > 0 && leaves(run[at - 1]!)) at--
  return { rest: run.slice(0, at).filter((m) => !leaves(m)), under: run.slice(at) }
}

function pushStretch(units: Unit[], run: GroupMember[], open: boolean, tucked?: ThinkingTest): void {
  const first = run.findIndex(isAction)
  const { rest, under } = splitRun(run.slice(first), open, tucked)
  for (const m of run.slice(0, first)) units.push({ kind: 'item', item: m })
  if (rest.length === 1) units.push({ kind: 'item', item: rest[0]! })
  else pushRunUnits(units, rest, true)
  for (const m of under) units.push({ kind: 'item', item: m })
}

function pushWoken(units: Unit[], { rest, under }: SplitRun, wake: WakeItem): void {
  units.push(rest.length ? { kind: 'group', items: rest, wake, still: true } : { kind: 'wake', item: wake })
  for (const m of under) units.push({ kind: 'item', item: m })
}

function pushRunUnits(units: Unit[], run: GroupMember[], still = false): void {
  const actions = run.filter(isAction)
  const segs = groupSegments(run)
  const actionSegs = segs.filter((s) => s.kind !== 'think')
  const only = actionSegs.length === 1 ? actionSegs[0]! : undefined
  if (only?.kind !== 'rollup') {
    units.push({ kind: 'group', items: run, ...(still ? { still: true as const } : {}) })
    return
  }
  for (const s of segs) {
    units.push(
      s.kind === 'think' ? { kind: 'item', item: s.item, grouped: true } : { kind: 'editRollup', path: only.path, items: actions }
    )
  }
}

export type GroupSegment =
  | { kind: 'rollup'; path: string; items: ActionItem[] }
  | { kind: 'single'; item: ActionItem }
  | { kind: 'think'; item: ThinkingItem }

export function groupSegments(items: GroupMember[]): GroupSegment[] {
  const segs: GroupSegment[] = []
  let muts: ActionItem[] = []
  let path: string | undefined
  let held: ThinkingItem[] = []
  const flushMuts = () => {
    if (muts.length === 1) segs.push({ kind: 'single', item: muts[0]! })
    else if (muts.length > 1) segs.push({ kind: 'rollup', path: path!, items: muts })
    muts = []
    path = undefined
    for (const t of held) segs.push({ kind: 'think', item: t })
    held = []
  }
  for (const it of items) {
    if (it.role === 'thinking') {
      if (muts.length) held.push(it)
      else segs.push({ kind: 'think', item: it })
      continue
    }
    const p = mutationPath(it) || (muts.length && isPendingMutation(it) ? path : undefined)
    if (p !== undefined) {
      if (muts.length && p !== path) flushMuts()
      path = p
      muts.push(it)
      continue
    }
    flushMuts()
    segs.push({ kind: 'single', item: it })
  }
  flushMuts()
  return segs
}

export function topLevel(items: ThreadItem[]): ThreadItem[] {
  const taskIds = new Set<string>()
  for (const it of items) if (it.role === 'action' && it.card.kind === 'task') taskIds.add(it.card.id)
  return items.filter((it) => {
    const pid = subAgentParentId(it)
    return !pid || !taskIds.has(pid)
  })
}

export function subAgentParentId(it: ThreadItem): string | undefined {
  return it.role === 'action'
    ? it.card.parentId
    : it.role === 'assistant' || it.role === 'thinking' || it.role === 'notice'
      ? it.parentId
      : undefined
}
