// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, ElicitationApi, McpApi, PluginsApi } from '@shared/protocol'
import { command } from './command'

export const mcpCommands: { [K in keyof (McpApi & PluginsApi & ElicitationApi)]: BridgeFn<K> } = {
  setProjectMcpServerEnabled: command('setProjectMcpServerEnabled'),
  listMcpServerConfigs: command('listMcpServerConfigs'),
  saveMcpServer: command('saveMcpServer'),
  removeMcpServer: command('removeMcpServer'),
  setMcpServerApproval: command('setMcpServerApproval'),
  mcpMoveNotice: command('mcpMoveNotice'),
  dismissMcpMoveNotice: command('dismissMcpMoveNotice'),
  listMcpCatalog: command('listMcpCatalog'),
  mcpRoster: command('mcpRoster'),
  pluginRoster: command('pluginRoster'),
  pluginCatalog: command('pluginCatalog'),
  setPluginEnabled: command('setPluginEnabled'),
  installPlugin: command('installPlugin'),
  uninstallPlugin: command('uninstallPlugin'),
  trustPluginHooks: command('trustPluginHooks'),
  codexMcpRoster: command('codexMcpRoster'),
  engineMcpServer: command('engineMcpServer'),
  saveEngineMcpServer: command('saveEngineMcpServer'),
  removeEngineMcpServer: command('removeEngineMcpServer'),
  reconnectMcpServer: command('reconnectMcpServer'),
  signInMcpServer: command('signInMcpServer'),
  signOutMcpServer: command('signOutMcpServer'),
  reconnectProjectMcpServer: command('reconnectProjectMcpServer'),
  openClaudeMcpTerminal: command('openClaudeMcpTerminal'),
  answerElicitation: command('answerElicitation'),
  predictColdWrite: command('predictColdWrite'),
  testMcpServer: command('testMcpServer'),
}
