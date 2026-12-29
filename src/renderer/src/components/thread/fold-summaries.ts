// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { EXTENSION_BROWSERS, type ActionKind, type FileChange, type TaskEndStatus, type WakeKind, type WakeTask } from '@shared/protocol'
import { lineDiff, opSides, withoutLastBreak } from '@shared/line-diff'
import {
  groupSegments,
  mcpServer,
  type ActionItem,
  type GroupMember,
  type GroupSegment
} from './units'
import { isBrowserTool, isChromeExtTool, isChromeTool } from '../browser/browserRow'
import { isComputerTool } from './actions/computerRow'
import { clip, narrateAction } from '../lib/actionVerb'
import { fmtTokens } from '../lib/format'
import { getT } from '../../i18n'

const STEP_NOUN: Partial<Record<ActionKind, string>> = {
  read: 'read',
  search: 'search',
  edit: 'edit',
  write: 'write',
  bash: 'command',
  other: 'tool',
  skill: 'skill'
}
const NOUN_ORDER = ['read', 'search', 'web', 'edit', 'write', 'command', 'bgTask', 'tool', 'skill']
const MCP = 'mcp:'
const EXT_NOUN: Record<string, string> = { Chrome: 'chromeCall', Edge: 'edgeCall', Brave: 'braveCall' }
const browserOf = (name: string): string => EXTENSION_BROWSERS.find((b) => name.startsWith(b)) ?? name
type Seg = Exclude<GroupSegment, { kind: 'think' }>

function ownBrowser(seg: Seg): string | undefined {
  if (seg.kind === 'rollup') return undefined
  const { tool, name } = seg.item.card
  return isBrowserTool(tool) ? 'Browser' : isChromeExtTool(tool) ? browserOf(name) : undefined
}

function segmentNoun(seg: Seg, mixed: boolean): string {
  if (seg.kind === 'rollup')
    return seg.items.some((it) => it.card.kind === 'write') ? 'write' : 'edit'
  const server = mcpServer(seg.item.card)
  if (server) {
    if (isBrowserTool(seg.item.card.tool)) return 'browserCall'
    if (isChromeExtTool(seg.item.card.tool)) return (!mixed && EXT_NOUN[browserOf(seg.item.card.name)]) || 'browserCall'
    if (isComputerTool(seg.item.card.tool)) return 'computerCall'
    return isChromeTool(seg.item.card.tool) ? 'chromeCall' : `${MCP}${server}`
  }
  if (seg.item.card.background) return 'bgTask'
  const kind = seg.item.card.kind
  return STEP_NOUN[kind] ?? kind
}

function nounCount(noun: string, count: number): string {
  const t = getT()
  if (noun.startsWith(MCP)) return t('thread.fold.n.mcp', { count, server: noun.slice(MCP.length) })
  return t('thread.fold.n.step', { count, noun })
}

export function groupCounts(items: ActionItem[]): string[] {
  const byNoun = new Map<string, number>()
  const segs = groupSegments(items).filter((seg): seg is Seg => seg.kind !== 'think')
  const mixed = new Set(segs.map(ownBrowser).filter(Boolean)).size > 1
  for (const seg of segs) {
    const noun = segmentNoun(seg, mixed)
    byNoun.set(noun, (byNoun.get(noun) ?? 0) + 1)
  }
  const nouns = [...byNoun.keys()].sort((a, b) => {
    const ia = NOUN_ORDER.indexOf(a)
    const ib = NOUN_ORDER.indexOf(b)
    return (ia === -1 ? NOUN_ORDER.length : ia) - (ib === -1 ? NOUN_ORDER.length : ib)
  })
  return nouns.map((noun) => nounCount(noun, byNoun.get(noun)!))
}

export const wakeLabel = (task: WakeTask): string => getT()('thread.wake.label', { kind: task.kind, status: task.status })

export function wakeRowLabel(task: WakeTask): string {
  const label = wakeLabel(task)
  if (task.kind !== 'workflow') return label
  if (task.phases) return getT()('thread.wake.ranPhases', { label, count: task.phases })
  return task.agents ? getT()('thread.wake.ranAgents', { label, count: task.agents }) : label
}

export function wakeClause(tasks: WakeTask[]): string {
  if (tasks.length === 1) return wakeLabel(tasks[0]!)
  const kinds = new Set(tasks.map((t) => t.kind))
  const kind: WakeKind | 'mixed' = kinds.size === 1 ? tasks[0]!.kind : 'mixed'
  const status: TaskEndStatus | 'mixed' = new Set(tasks.map((t) => t.status)).size > 1 ? 'mixed' : tasks[0]!.status
  return getT()('thread.wake.clause', { count: String(tasks.length), kind, status })
}

export function workingMember(items: GroupMember[]): GroupMember | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const m = items[i]!
    if (m.role === 'thinking' ? m.streaming : m.card.status === 'running') return m
  }
  return undefined
}

export function liveNarration(m: GroupMember): string {
  if (m.role === 'thinking')
    return m.tokens
      ? getT()('thread.fold.thinkingTokens', { count: m.tokens, tokens: fmtTokens(m.tokens) })
      : getT()('thread.thinking.thinking')
  const title = m.card.kind === 'bash' ? (m.summaryText ?? m.card.subtitle ?? '').trim() : ''
  return title ? clip(title) : narrateAction(m)
}

interface EditChain {
  before: string
  after: string
}

function chainOps(diffs: FileChange[]): EditChain[] {
  const chains: EditChain[] = []
  for (const d of diffs) {
    const op = opSides(d.hunks)
    const host = op.before
      ? [...chains].reverse().find((c) => c.after.includes(op.before))
      : undefined
    if (host) host.after = host.after.replace(op.before, () => op.after)
    else chains.push(d.changeType === 'A' ? { ...op, after: `${op.after}\n` } : op)
  }
  return chains
}

function stitchOps(last: FileChange, ops: FileChange[]): FileChange {
  return {
    ...last,
    additions: ops.reduce((n, d) => n + d.additions, 0),
    deletions: ops.reduce((n, d) => n + d.deletions, 0),
    hunks: ops.flatMap((d, i) => [{ type: 'hunk' as const, text: `@@ edit ${i + 1} of ${ops.length} @@` }, ...d.hunks])
  }
}

export function editRollupNetDiff(items: ActionItem[]): FileChange | undefined {
  const diffs = items.flatMap((it) => it.diff ?? [])
  const last = diffs[diffs.length - 1]
  if (!last || diffs.length === 1) return last
  if (diffs.some((d) => d.truncated)) return stitchOps(last, diffs)

  const nets = chainOps(diffs).map((c) => lineDiff(c.before, c.before ? c.after : withoutLastBreak(c.after)))
  return {
    ...last,
    additions: nets.reduce((n, d) => n + d.additions, 0),
    deletions: nets.reduce((n, d) => n + d.deletions, 0),
    ...(nets.some((d) => d.truncated) ? { truncated: true } : {}),
    hunks:
      nets.length === 1
        ? nets[0]!.hunks
        : nets.flatMap((d, i) => [
            { type: 'hunk' as const, text: `@@ change ${i + 1} of ${nets.length} @@` },
            ...d.hunks
          ])
  }
}

export function editRollupSummary(items: ActionItem[]): {
  verb: string
  countWord: 'changes' | 'edits'
  count: number
  additions: number
  deletions: number
  failed: boolean
  anyRunning: boolean
} {
  const failed = items.some((it) => it.card.status === 'error')
  const anyRunning = items.some((it) => it.card.status === 'running')
  const hasCreate = items.some((it) => it.card.kind === 'write')
  const net = editRollupNetDiff(items)
  return {
    verb: getT()(
      anyRunning
        ? hasCreate
          ? 'thread.fold.verb.writing'
          : 'thread.fold.verb.editing'
        : hasCreate
          ? 'thread.fold.verb.wrote'
          : 'thread.fold.verb.edited'
    ),
    countWord: hasCreate ? 'changes' : 'edits',
    count: items.length,
    additions: net?.additions ?? 0,
    deletions: net?.deletions ?? 0,
    failed,
    anyRunning
  }
}
