// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { codexModelId } from '@shared/codex'
import type { HistoryItem, SubAgentMeta } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { ItemCompletion } from './cards'
import { pooled } from './pooled'
import { historyFromTurns } from './replay'
import type { Thread } from './server/protocol/v2/Thread'
import type { Turn } from './server/protocol/v2/Turn'
import { childTurnOutcome, spawnedChildren, subAgentOutcomes } from './subagent-cards'

export interface ChildReads {
  thread(threadId: string): Promise<Thread>
  turns(threadId: string): Promise<Turn[]>
  lastTurn(threadId: string): Promise<Turn | undefined>
}

export interface SubAgentTree {
  runs: Record<string, HistoryItem[]>
  meta: Record<string, SubAgentMeta>
}

interface ChildRead {
  thread?: Thread | undefined
  turns?: Turn[] | undefined
}

export const MAX_CHILD_DEPTH = 4
export const MAX_CHILDREN = 64

const log = logger('codex/history')

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export class CodexSubAgentHistory {
  public constructor(private readonly atWork: (threadId: string) => boolean = () => false) {}

  public async tree(children: string[], reads: ChildReads, cwd: string): Promise<SubAgentTree> {
    const read = new Map<string, ChildRead>()
    let level = children
    for (let depth = 1; depth <= MAX_CHILD_DEPTH && level.length; depth++) {
      const ids = [...new Set(level)].filter((id) => !read.has(id)).slice(0, MAX_CHILDREN - read.size)
      const got = await pooled(ids, (id) => readChild(id, reads))
      for (const [id, child] of got) read.set(id, child)
      level = got.flatMap(([, child]) => spawnedChildren(child.turns ?? []))
    }
    return assemble(read, cwd, this.atWork)
  }

  public async outcomes(rootTurns: Turn[], reads: Pick<ChildReads, 'lastTurn'>): Promise<Map<string, ItemCompletion>> {
    const ended = subAgentOutcomes(rootTurns)
    const open = spawnedChildren(rootTurns).filter((child) => !ended.has(child)).slice(0, MAX_CHILDREN)
    const out = new Map<string, ItemCompletion>()
    await Promise.all(
      open.map(async (child) => {
        const outcome = this.atWork(child) ? working(child) : childTurnOutcome(child, await safely(child, 'last turn', () => reads.lastTurn(child)))
        if (outcome) out.set(child, outcome)
      })
    )
    return out
  }
}

async function readChild(id: string, reads: ChildReads): Promise<[string, ChildRead]> {
  const [thread, turns] = await Promise.all([safely(id, 'thread', () => reads.thread(id)), safely(id, 'turns', () => reads.turns(id))])
  return [id, { thread, turns }]
}

async function safely<T>(id: string, what: string, read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read()
  } catch (err) {
    log.warn(`sub-agent ${id}: ${what} unread: ${errorText(err)}`)
    return undefined
  }
}

const working = (actionId: string): ItemCompletion => ({ actionId, status: 'running', output: '' })

function assemble(read: Map<string, ChildRead>, cwd: string, atWork: (threadId: string) => boolean): SubAgentTree {
  const childOutcomes = new Map<string, ItemCompletion>()
  for (const [id, child] of read) {
    const outcome = atWork(id) ? working(id) : childTurnOutcome(id, child.turns?.at(-1))
    if (outcome) childOutcomes.set(id, outcome)
  }
  const tree: SubAgentTree = { runs: {}, meta: {} }
  for (const [id, child] of read) {
    if (child.turns) tree.runs[id] = historyFromTurns(child.turns, { cwd, partials: {}, child: true, childOutcomes })
    if (child.thread) tree.meta[id] = metaOf(child.thread, child.turns ?? [])
  }
  return tree
}

function metaOf(thread: Thread, turns: Turn[]): SubAgentMeta {
  const durations = turns.flatMap((t) => (t.durationMs === null ? [] : [t.durationMs]))
  return {
    ...(thread.model ? { model: codexModelId(thread.model) } : {}),
    ...(durations.length ? { durationMs: durations.reduce((a, b) => a + b, 0) } : {})
  }
}
