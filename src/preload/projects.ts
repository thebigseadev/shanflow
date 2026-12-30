// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, ProjectApi, ProjectConfigApi, ProjectLinkApi } from '@shared/protocol'
import { command } from './command'

export const projectCommands: { [K in keyof (ProjectApi & ProjectLinkApi & ProjectConfigApi)]: BridgeFn<K> } = {
  listProjects: command('listProjects'),
  addProject: command('addProject'),
  askProjectTrust: command('askProjectTrust'),
  answerFolderTrust: command('answerFolderTrust'),
  ensurePlayground: command('ensurePlayground'),
  isFolderEmpty: command('isFolderEmpty'),
  renameProject: command('renameProject'),
  removeProject: command('removeProject'),
  listProjectLinks: command('listProjectLinks'),
  setProjectLinks: command('setProjectLinks'),

  getClaudeMd: command('getClaudeMd'),
  saveClaudeMd: command('saveClaudeMd'),
  getMemoryInfo: command('getMemoryInfo'),
  listPermissionRules: command('listPermissionRules'),
  getSandboxSettings: command('getSandboxSettings'),
  setSandboxSettings: command('setSandboxSettings'),
  removePermissionRule: command('removePermissionRule'),
  hooksAndCommands: command('hooksAndCommands'),
  scaffoldConfigEntry: command('scaffoldConfigEntry'),
  removeConfigEntry: command('removeConfigEntry'),
  openConfigFile: command('openConfigFile'),
  createInstructionFile: command('createInstructionFile'),
  openCodexConfig: command('openCodexConfig'),
  getProjectVcs: command('getProjectVcs')
}
