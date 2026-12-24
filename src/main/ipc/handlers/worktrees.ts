// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { WorktreeBranchPick, WorktreeForkPick } from '@shared/protocol'
import type { HandlerContext, HandlersFor } from '../handler-context'

export function worktreeHandlers(
  ctx: HandlerContext
): HandlersFor<'getWorktreeSetup' | 'initGit' | 'listWorktrees' | 'createWorktree' | 'changedFileCount' | 'moveToWorktree' | 'forkToWorktree' | 'getWorktreeFacts' | 'removeWorktree' | 'deletableWorktrees'> {
  return {
    getWorktreeSetup: (projectId: string) => ctx.manager.worktrees.setupForProject(projectId),
    initGit: (projectId: string) => ctx.manager.worktrees.initGitForProject(projectId),
    listWorktrees: (projectId: string) => ctx.manager.worktrees.listForProject(projectId),
    createWorktree: (projectId: string, name: string, branch?: WorktreeBranchPick) =>
      ctx.manager.worktrees.createForProject(projectId, name, branch),
    changedFileCount: (projectId: string, sessionId?: string) => ctx.manager.worktrees.changedFiles(projectId, sessionId),
    moveToWorktree: (sessionId: string, name: string) => ctx.manager.moveToWorktree(sessionId, name),
    forkToWorktree: (sessionId: string, name: string, fork?: WorktreeForkPick) => ctx.manager.forkToWorktree(sessionId, name, fork),
    getWorktreeFacts: (_projectId: string, path: string) => ctx.manager.worktrees.factsForPath(path),
    removeWorktree: (projectId: string, path: string) => ctx.manager.removeWorktree(projectId, path),
    deletableWorktrees: (sessionIds: string[]) => ctx.manager.deletableWorktrees(sessionIds)
  }
}
