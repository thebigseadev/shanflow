// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, MoveToWorktreeResult, Session, SessionWorktree, WorktreeForkPick } from '@shared/protocol'
import { sessionRoot } from '@shared/protocol'
import type { Ports } from '../ports'
import { logger } from '../platform/logger'
import { ForkRefused } from './fork-failure'
import { requireSession } from './session-lookup'
import type { WorktreeCoordinator } from './worktree-coordinator'

const flog = logger('worktree')

export interface WorktreeForkHost {
  engine: { isRunning: (sessionId: string) => boolean }
  worktrees: Pick<WorktreeCoordinator, 'createForProject'> & { locks: Pick<WorktreeCoordinator['locks'], 'sync'> }
  forkSession(sessionId: string, beforePrompt?: string, engine?: AgentEngine, into?: SessionWorktree): Promise<Session>
  removeWorktree(projectId: string, path: string): Promise<void>
}

export class WorktreeFork {
  public constructor(
    private readonly ports: Pick<Ports, 'sessionStore' | 'worktreeMetaStore'>,
    private readonly host: WorktreeForkHost
  ) {}

  public async fork(sessionId: string, name: string, pick: WorktreeForkPick = {}): Promise<MoveToWorktreeResult> {
    const source = requireSession(this.ports, sessionId)
    if (this.host.engine.isRunning(sessionId)) return { ok: false, reason: 'busy' }
    const { projectId, projectPath } = source
    const made = await this.host.worktrees.createForProject(projectId, name, undefined, { from: sessionRoot(source), by: 'copy' })
    if (!made.ok) return made
    const { path, branch } = made.worktree
    const base = this.ports.worktreeMetaStore.getWorktreeMeta(path)?.base ?? ''
    try {
      const session = await this.host.forkSession(sessionId, pick.beforePrompt, pick.engine, { path, name, branch, base, createdBranch: true })
      void this.host.worktrees.locks.sync(projectId, projectPath)
      return { ok: true, worktree: made.worktree, session }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      flog.warn(`[${sessionId.slice(0, 8)}] fork to a new worktree failed; removing ${name}: ${message}`)
      await this.host.removeWorktree(projectId, path).catch((err) => flog.warn(`${name} not removed: ${err instanceof Error ? err.message : err}`))
      return e instanceof ForkRefused && e.code === 'running' ? { ok: false, reason: 'busy' } : { ok: false, reason: 'git', message, field: 'branch' }
    }
  }
}
