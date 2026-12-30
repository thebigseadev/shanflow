// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { firstSentence } from '@shared/codex'
import type { ActionCard } from '@shared/protocol'
import { classify, label } from '../tool-format'
import type { ItemCompletion } from './cards'
import { turnErrorCopy } from './errors'
import type { SpawnItem } from './features'
import type { CollabAgentState } from './server/protocol/v2/CollabAgentState'
import type { CollabAgentTool } from './server/protocol/v2/CollabAgentTool'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'
import type { Turn } from './server/protocol/v2/Turn'
import type { TurnError } from './server/protocol/v2/TurnError'

const FALLBACK_TITLE = 'Sub-agent'
const MAX_TITLE = 80

export function subAgentCard(childThreadId: string, title: string, parentId?: string): ActionCard {
  return {
    id: childThreadId,
    kind: classify('Agent'),
    name: label('Agent'),
    tool: 'Agent',
    subtitle: title,
    destructive: false,
    status: 'running',
    ...(parentId !== undefined ? { parentId } : {})
  }
}

export function spawnTitle(item: SpawnItem): string {
  const raw = item.type === 'subAgentActivity' ? (item.agentPath.split('/').pop() ?? '').replace(/[_-]+/g, ' ') : firstLine(item.prompt)
  const title = raw.trim()
  return title ? title.slice(0, MAX_TITLE) : FALLBACK_TITLE
}

const firstLine = (text: string | null): string => text?.trim().split('\n')[0] ?? ''

export function spawnedChildren(turns: Turn[]): string[] {
  const out = new Set<string>()
  for (const turn of turns) for (const item of turn.items) for (const child of spawnedBy(item)) out.add(child)
  return [...out]
}

export function spawnedBy(item: ThreadItem): string[] {
  if (item.type === 'subAgentActivity') return item.kind === 'started' ? [item.agentThreadId] : []
  return item.type === 'collabAgentToolCall' && item.tool === 'spawnAgent' ? item.receiverThreadIds : []
}

export function subAgentOutcomes(turns: Turn[]): Map<string, ItemCompletion> {
  const out = new Map<string, ItemCompletion>()
  for (const turn of turns) for (const item of turn.items) applyOutcomes(out, item)
  return out
}

function applyOutcomes(out: Map<string, ItemCompletion>, item: ThreadItem): void {
  const reopened = reopenedBy(item)
  for (const child of reopened) out.delete(child)
  if (reopened.length) return
  for (const c of itemOutcomes(item)) out.set(c.actionId, c)
}

const REOPENS: ReadonlySet<CollabAgentTool> = new Set(['sendInput', 'resumeAgent', 'followupTask'])

export function reopenedBy(item: ThreadItem): string[] {
  if (item.type === 'subAgentActivity') return item.kind === 'interacted' ? [item.agentThreadId] : []
  return item.type === 'collabAgentToolCall' && REOPENS.has(item.tool) ? item.receiverThreadIds : []
}

function itemOutcomes(item: ThreadItem): ItemCompletion[] {
  if (item.type === 'subAgentActivity') {
    if (item.kind === 'completed') return [done(item.agentThreadId)]
    return item.kind === 'interrupted' ? [interrupted(item.agentThreadId)] : []
  }
  if (item.type !== 'collabAgentToolCall') return []
  return Object.entries(item.agentsStates).flatMap(([child, state]) => {
    const outcome = state && stateOutcome(child, state)
    return outcome ? [outcome] : []
  })
}

function failureLabel(error: TurnError): string {
  const { text, failure } = turnErrorCopy(error)
  return failure === 'auth' ? firstSentence(text) : text
}

export function childTurnOutcome(childThreadId: string, last: Turn | undefined): ItemCompletion | undefined {
  switch (last?.status) {
    case 'completed':
      return done(childThreadId)
    case 'failed':
      return failed(childThreadId, last.error ? failureLabel(last.error) : 'failed')
    case 'interrupted':
      return interrupted(childThreadId)
    default:
      return undefined
  }
}

function stateOutcome(child: string, state: CollabAgentState): ItemCompletion | undefined {
  switch (state.status) {
    case 'completed':
      return done(child)
    case 'errored':
      return failed(child, state.message ?? 'failed')
    case 'interrupted':
      return interrupted(child)
    default:
      return undefined
  }
}

const done = (actionId: string): ItemCompletion => ({ actionId, status: 'done', output: '' })
const interrupted = (actionId: string): ItemCompletion => ({ actionId, status: 'error', resultLabel: 'interrupted', output: '' })
const failed = (actionId: string, message: string): ItemCompletion => ({ actionId, status: 'error', resultLabel: message, output: '' })
