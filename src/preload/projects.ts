// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, HistorySyncApi, ProjectApi, ProjectConfigApi, ProjectLinkApi } from '@shared/protocol'
import { command } from './command'

export const projectCommands: {
  [K in keyof (ProjectApi & ProjectLinkApi & ProjectConfigApi & HistorySyncApi)]: BridgeFn<K>
} = {
  listProjects: command('listProjects'),
  addProject: command('addProject'),
  ensurePlayground: command('ensurePlayground'),
  isFolderEmpty: command('isFolderEmpty'),
  renameProject: command('renameProject'),
  removeProject: command('removeProject'),
  listProjectLinks: command('listProjectLinks'),
  setProjectLinks: command('setProjectLinks'),

  checkHistorySync: command('checkHistorySync'),
  scanHistory: command('scanHistory'),
  applyHistorySync: command('applyHistorySync'),
  getHistorySyncMode: command('getHistorySyncMode'),
  setHistorySyncMode: command('setHistorySyncMode'),

  getClaudeMd: command('getClaudeMd'),
  saveClaudeMd: command('saveClaudeMd'),
  getMemoryInfo: command('getMemoryInfo'),
  listPermissionRules: command('listPermissionRules'),
  getSandboxSettings: command('getSandboxSettings'),
  setSandboxSettings: command('setSandboxSettings'),
  removePermissionRule: command('removePermissionRule'),
  getProjectAutomation: command('getProjectAutomation'),
  scaffoldConfigEntry: command('scaffoldConfigEntry'),
  openConfigFile: command('openConfigFile'),
  createInstructionFile: command('createInstructionFile'),
  openCodexConfig: command('openCodexConfig'),
  getProjectVcs: command('getProjectVcs')
}
