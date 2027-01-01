// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { contextBridge, webUtils } from 'electron'
import {
  CHANNELS,
  type AgentEvent,
  type BridgeFn,
  type CommandName,
  type PreloadNonCommand,
  type Platform
} from '@shared/protocol'
import { folderQuestionOn } from '@shared/folder-question'
import { allBrowserCommands } from './browser'
import { boardCommands } from './board'
import { sessionMapCommands } from './session-map'
import { changesBridge } from './changes'
import { claudeRuleCommands } from './claude-rules'
import { conversationLimitCommands } from './conversation-limits'
import { command, listen } from './command'
import { composerCommands } from './composer'
import { dictationCommands } from './dictation'
import { asideCommands } from './asides'
import { engineCommands } from './engines'
import { fileViewerBridge } from './file-viewer'
import { mcpCommands } from './mcp'
import { messagingCommands } from './messaging'
import { organizationCommands } from './organization'
import { osCommands } from './os'
import { phoneCommands } from './phone'
import { projectCommands } from './projects'
import { remoteSyncCommands } from './remote-sync'
import { requestCommands } from './requests'
import { sessionCommands } from './sessions'
import { sessionToolCommands } from './session-tools'
import { settingsCommands } from './settings'
import { terminalBridge } from './terminals'
import { toolWindowBridge } from './tool-windows'
import { turnCommands } from './turns'
import { updateCommands } from './updates'
import { usageCommands } from './usage'

const platform: Platform =
  process.platform === 'darwin' ? 'darwin' : process.platform === 'win32' ? 'win32' : 'linux'

const api: { [K in CommandName]: BridgeFn<K> } & PreloadNonCommand = {
  platform,
  homeDir: process.env.HOME ?? process.env.USERPROFILE ?? '',
  folderQuestion: folderQuestionOn(process.env),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  rendererReady: command('rendererReady'),
  windowFailed: command('windowFailed'),
  confirmQuit: command('confirmQuit'),
  dismissQuit: command('dismissQuit'),
  quitProcesses: command('quitProcesses'),
  popupAppMenu: (at) => command('popupAppMenu')(at),

  ...projectCommands,
  ...claudeRuleCommands,
  ...conversationLimitCommands,
  ...sessionCommands,
  ...usageCommands,
  ...organizationCommands,
  ...messagingCommands,
  ...composerCommands,
  ...dictationCommands,
  ...asideCommands,
  ...sessionToolCommands,
  ...changesBridge,
  ...settingsCommands,
  ...mcpCommands,
  ...osCommands,
  ...engineCommands,
  ...fileViewerBridge,
  ...terminalBridge,
  ...remoteSyncCommands,
  ...phoneCommands,
  ...turnCommands,
  ...updateCommands,
  ...allBrowserCommands,
  ...toolWindowBridge,
  ...boardCommands,
  ...sessionMapCommands,
  ...requestCommands,

  onEvent: listen<AgentEvent>(CHANNELS.event),
  onMenuCommand: listen<string>(CHANNELS.menuCommand)
}

contextBridge.exposeInMainWorld('api', api)
