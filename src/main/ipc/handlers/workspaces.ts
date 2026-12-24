// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { DEFAULT_WORKSPACE_ID } from '@shared/protocol'
import type { HandlerContext, HandlersFor } from '../handler-context'
import { removeProjects } from './projects'

export function workspaceHandlers(
  ctx: HandlerContext
): HandlersFor<
  | 'listWorkspaces'
  | 'getWorkspaceTabs'
  | 'createWorkspace'
  | 'renameWorkspace'
  | 'setWorkspaceColor'
  | 'saveProjectOrder'
  | 'removeWorkspace'
  | 'moveProjectToWorkspace'
  | 'saveWorkspaceTabs'
> {
  const changed = <T>(v: T): T => {
    ctx.workspacesChanged?.()
    return v
  }
  return {
    listWorkspaces: () => ctx.workspaceStore.listWorkspaces(),
    getWorkspaceTabs: () => ctx.workspaceStore.getWorkspaceTabs(),
    createWorkspace: (name: string) => changed(ctx.workspaceStore.createWorkspace(name)),
    renameWorkspace: (workspaceId: string, name: string) => changed(ctx.workspaceStore.renameWorkspace(workspaceId, name)),
    setWorkspaceColor: (workspaceId, color) => ctx.workspaceStore.setWorkspaceColor(workspaceId, color),
    saveProjectOrder: (workspaceId, projectIds) => ctx.workspaceStore.saveProjectOrder(workspaceId, projectIds),
    removeWorkspace: async (workspaceId: string) => {
      if (workspaceId !== DEFAULT_WORKSPACE_ID) {
        const projects = ctx.manager.projectAdmin.listProjects().filter((p) => p.workspaceId === workspaceId)
        await removeProjects(ctx, projects.map((p) => p.id))
      }
      return changed(ctx.workspaceStore.removeWorkspace(workspaceId))
    },
    moveProjectToWorkspace: (projectId: string, workspaceId: string) =>
      ctx.workspaceStore.moveProjectToWorkspace(projectId, workspaceId),
    saveWorkspaceTabs: (tabs) => ctx.workspaceStore.saveWorkspaceTabs(tabs)
  }
}
