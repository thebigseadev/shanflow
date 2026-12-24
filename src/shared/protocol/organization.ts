// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { GroupId, ProjectId, SessionId, WorkspaceId } from './brand'
import type { AssignResult, Group, GroupResult, Workspace, WorkspaceColor, WorkspaceTabs } from './domain'

export interface GroupApi {
  listGroups(): Promise<Group[]>
  createGroup(projectId: ProjectId, name: string): Promise<GroupResult>
  renameGroup(groupId: GroupId, name: string): Promise<GroupResult>
  removeGroup(groupId: GroupId): Promise<void>
  assignSessionToGroup(sessionId: SessionId, groupId: GroupId | null): Promise<AssignResult>
  saveGroupOrder(projectId: ProjectId, orderedIds: string[]): Promise<void>
}

export interface WorkspaceApi {
  listWorkspaces(): Promise<Workspace[]>
  getWorkspaceTabs(): Promise<WorkspaceTabs>
  createWorkspace(name: string): Promise<Workspace>
  renameWorkspace(workspaceId: WorkspaceId, name: string): Promise<void>
  setWorkspaceColor(workspaceId: WorkspaceId, color: WorkspaceColor): Promise<void>
  saveProjectOrder(workspaceId: WorkspaceId, projectIds: ProjectId[]): Promise<void>
  removeWorkspace(workspaceId: WorkspaceId): Promise<WorkspaceTabs>
  moveProjectToWorkspace(projectId: ProjectId, workspaceId: WorkspaceId): Promise<void>
  saveWorkspaceTabs(tabs: WorkspaceTabs): Promise<void>
}
