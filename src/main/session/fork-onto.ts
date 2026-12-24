// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { AgentEngine, OptionOverrides, Session, SessionWorktree } from '@shared/protocol'
import { asSessionId, SCHEMA_VERSION, sessionRoot } from '@shared/protocol'
import { ENGINE_IDS, ENGINE_NAME, sessionEngine } from '@shared/engines'

const FORK_MARK = ' (fork)'
const ANY_FORK_MARK = new RegExp(` \\((?:(?:${ENGINE_IDS.map((e) => ENGINE_NAME[e]).join('|')}) )?fork\\)$`)
const ENGINE_OWN_OPTIONS = ['model', 'fallbackModel', 'thinking', 'fastMode', 'outputStyle', 'skills', 'skillsOff', 'mcpOff'] as const

export interface ForkTo {
  target: AgentEngine
  anchor?: string | undefined
  into?: SessionWorktree | undefined
}

type Place = Pick<Session, 'groupId' | 'worktree' | 'enteredWorktree' | 'forkedFolder'>

function beside({ id, groupId, worktree, enteredWorktree, forkedFolder }: Session): Place {
  return {
    ...(groupId ? { groupId } : {}),
    ...(worktree ? { worktree: { ...worktree, borrowedFrom: worktree.borrowedFrom ?? id } } : {}),
    ...(enteredWorktree ? { enteredWorktree: { ...enteredWorktree } } : {}),
    ...(forkedFolder ? { forkedFolder } : {})
  }
}

export function forkOnto(source: Session, target: AgentEngine, now: number, into?: SessionWorktree): Session {
  const same = target === sessionEngine(source)
  const { extraDirs } = source
  const options = same ? source.options && structuredClone(source.options) : withoutEngineOptions(source.options)
  return {
    id: asSessionId(randomUUID()),
    projectId: source.projectId,
    projectPath: source.projectPath,
    title: same ? sameEngineTitle(source.title) : `${source.title.replace(ANY_FORK_MARK, '')} (${ENGINE_NAME[target]} fork)`,
    status: 'idle',
    createdAt: now,
    lastActiveAt: now,
    archived: false,
    schemaVersion: SCHEMA_VERSION,
    ...(target !== 'claude' ? { engine: target } : {}),
    ...(options ? { options } : {}),
    ...(into ? { worktree: into, forkedFolder: sessionRoot(source) } : beside(source)),
    ...(extraDirs?.length ? { extraDirs: [...extraDirs] } : {})
  }
}

const sameEngineTitle = (title: string): string => (title.endsWith(FORK_MARK) ? title : `${title}${FORK_MARK}`)

function withoutEngineOptions(options: OptionOverrides | undefined): OptionOverrides | undefined {
  if (!options) return undefined
  const kept: OptionOverrides = { ...options }
  for (const key of ENGINE_OWN_OPTIONS) delete kept[key]
  return Object.keys(kept).length ? kept : undefined
}
