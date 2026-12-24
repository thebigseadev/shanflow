// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, GroupApi, WorkspaceApi, WorktreeApi } from '@shared/protocol'
import { command } from './command'

export const organizationCommands: { [K in keyof (WorktreeApi & GroupApi & WorkspaceApi)]: BridgeFn<K> } = {
  getWorktreeSetup: command('getWorktreeSetup'),
  initGit: command('initGit'),
  getWorktreeFacts: command('getWorktreeFacts'),
  listWorktrees: command('listWorktrees'),
  createWorktree: command('createWorktree'),
  changedFileCount: command('changedFileCount'),
  moveToWorktree: command('moveToWorktree'),
  forkToWorktree: command('forkToWorktree'),
  removeWorktree: command('removeWorktree'),
  deletableWorktrees: command('deletableWorktrees'),

  listGroups: command('listGroups'),
  createGroup: command('createGroup'),
  renameGroup: command('renameGroup'),
  removeGroup: command('removeGroup'),
  assignSessionToGroup: command('assignSessionToGroup'),
  saveGroupOrder: command('saveGroupOrder'),

  listWorkspaces: command('listWorkspaces'),
  getWorkspaceTabs: command('getWorkspaceTabs'),
  createWorkspace: command('createWorkspace'),
  renameWorkspace: command('renameWorkspace'),
  setWorkspaceColor: command('setWorkspaceColor'),
  saveProjectOrder: command('saveProjectOrder'),
  removeWorkspace: command('removeWorkspace'),
  moveProjectToWorkspace: command('moveProjectToWorkspace'),
  saveWorkspaceTabs: command('saveWorkspaceTabs')
}
