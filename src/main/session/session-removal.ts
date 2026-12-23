// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, Session, SessionWorktree } from '@shared/protocol'
import { ownsWorktree } from '@shared/protocol'
import { childrenOf } from '@shared/nesting'
import type { Ports } from '../ports'
import { relisted } from '../store/worktrees-meta'
import type { SessionLifecycle } from './session-lifecycle'
import type { TurnEngine } from './turn/turn-engine'
import type { WorktreeCoordinator } from './worktree-coordinator'

type Settled = Session & { worktree: SessionWorktree }

export interface SessionRemovalHost {
  engine: Pick<TurnEngine, 'isRunning' | 'interrupt'>
  lifecycle: Pick<SessionLifecycle, 'deleteSession'>
  worktrees: Pick<WorktreeCoordinator, 'closeRuling' | 'isOutside' | 'removeListed'>
  emit: (event: AgentEvent) => void
}

export class SessionRemoval {
  public constructor(
    private readonly ports: Pick<Ports, 'sessionStore' | 'projectStore' | 'worktreeMetaStore'>,
    private readonly host: SessionRemovalHost
  ) {}

  public deletableWorktrees(sessionIds: readonly string[]): string[] {
    const family = this.familyOf(sessionIds)
    const going = new Set<string>(family.map((s) => s.id))
    return this.madeForNested(family)
      .filter((s) => !this.usedBeyond(s.worktree.path, going))
      .map((s) => s.worktree.name)
  }

  public async delete(sessionIds: readonly string[], withWorktrees: boolean): Promise<void> {
    const family = this.familyOf(sessionIds)
    const made = this.madeForNested(family)
    const nestedToo = family.some((s) => family.some((parent) => parent.id === s.parentId))
    if (nestedToo) await this.stop(family)
    const showsCopy = this.ports.sessionStore.listAllSessions().some((s) => family.some((gone) => gone.id === s.importedFrom))
    for (const s of family.toReversed()) await this.host.lifecycle.deleteSession(s.id)
    if (nestedToo || showsCopy) this.host.emit({ type: 'sessions.refreshed' })
    void this.settle(made, withWorktrees)
  }

  public async removeWorktree(projectId: string, path: string): Promise<void> {
    const inside = this.ports.sessionStore.listAllSessions().filter((s) => s.projectId === projectId && s.worktree?.path === path)
    await this.stop(inside)
    if (this.host.worktrees.isOutside(path)) for (const s of inside) await this.host.lifecycle.deleteSession(s.id, undefined, true)
    else await this.delete(inside.map((s) => s.id), false)
    await this.host.worktrees.removeListed(projectId, path)
    this.host.emit({ type: 'sessions.refreshed' })
  }

  private familyOf(sessionIds: readonly string[]): Session[] {
    const all = this.ports.sessionStore.listAllSessions()
    const asked = all.filter((s) => sessionIds.includes(s.id))
    const nested = asked.flatMap((s) => childrenOf(all, s.id))
    return [...asked.filter((s) => !nested.includes(s)), ...nested]
  }

  private madeForNested(sessions: readonly Session[]): Settled[] {
    return sessions.filter((s): s is Settled => ownsWorktree(s) && !!this.ports.worktreeMetaStore.getWorktreeMeta(s.worktree!.path)?.nested)
  }

  private usedBeyond(path: string, going: ReadonlySet<string>): boolean {
    return this.ports.sessionStore
      .listAllSessions()
      .some((s) => !going.has(s.id) && (s.worktree?.path === path || s.enteredWorktree?.path === path))
  }

  private async stop(sessions: readonly Session[]): Promise<void> {
    for (const s of sessions) if (this.host.engine.isRunning(s.id)) await this.host.engine.interrupt(s.id)
  }

  private async settle(made: readonly Settled[], withWorktrees: boolean): Promise<void> {
    for (const { projectId, worktree } of made) {
      const project = this.ports.projectStore.getProject(projectId)
      const remove = withWorktrees && !this.usedBeyond(worktree.path, new Set())
      if (project) await this.host.worktrees.closeRuling(project, worktree, remove ? 'remove' : 'keep')
    }
  }
}

export function showLostWorktrees(ports: Pick<Ports, 'sessionStore' | 'projectStore' | 'worktreeMetaStore'>): void {
  const used = new Set(ports.sessionStore.listAllSessions().map((s) => s.worktree?.path))
  for (const project of ports.projectStore.listProjects()) {
    for (const meta of ports.worktreeMetaStore.listWorktreeMeta(project.id)) {
      if (meta.nested && !used.has(meta.path)) ports.worktreeMetaStore.upsertWorktreeMeta(relisted(meta))
    }
  }
}
