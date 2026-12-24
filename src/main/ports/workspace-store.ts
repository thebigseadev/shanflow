// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProjectId, Workspace, WorkspaceColor, WorkspaceId, WorkspaceTabs } from '@shared/protocol'

export interface WorkspaceStore {
  listWorkspaces(): Workspace[]
  getWorkspaceTabs(): WorkspaceTabs
  getActiveWorkspaceId(): WorkspaceId
  saveWorkspaceTabs(tabs: WorkspaceTabs): void
  createWorkspace(name: string): Workspace
  renameWorkspace(workspaceId: string, name: string): void
  setWorkspaceColor(workspaceId: string, color: WorkspaceColor): void
  saveProjectOrder(workspaceId: string, projectIds: ProjectId[]): void
  removeWorkspace(workspaceId: string): WorkspaceTabs
  moveProjectToWorkspace(projectId: string, workspaceId: string): void
}
