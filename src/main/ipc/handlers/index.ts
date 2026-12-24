// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HandlerContext, HandlerMap } from '../handler-context'
import { lifecycleHandlers } from './lifecycle'
import { projectHandlers } from './projects'
import { sessionHandlers } from './sessions'
import { pinHandlers } from './pins'
import { worktreeHandlers } from './worktrees'
import { groupHandlers } from './groups'
import { workspaceHandlers } from './workspaces'
import { attachmentHandlers } from './attachments'
import { turnHandlers } from './turns'
import { permissionHandlers } from './permissions'
import { messagingHandlers } from './messaging'
import { nestingHandlers } from './nesting'
import { composerHandlers } from './composer'
import { sessionToolHandlers } from './session-tools'
import { changesHandlers } from './changes'
import { settingsHandlers } from './settings'
import { providerHandlers } from './providers'
import { projectConfigHandlers } from './project-config'
import { osHandlers } from './os'
import { fileViewerHandlers } from './file-viewer'
import { reviewHandlers } from './review'
import { vcsHandlers } from './vcs'
import { timeMachineHandlers } from './time-machine'
import { terminalHandlers } from './terminal'
import { searchHandlers } from './search'
import { quitHandlers } from './quit'
import { updateHandlers } from './updates'
import { usageAnalyticsHandlers } from './usage-analytics'
import { smartRunHandlers } from './smart-run'
import { remoteSyncHandlers } from './remote-sync'
import { phoneHandlers } from './phone'
import { engineHandlers } from './engines'
import { browserHandlers } from './browser'
import { computerHandlers } from './computer'
import { dictationHandlers } from './dictation'
import { scheduleHandlers } from './schedules'
import { menuHandlers } from './menu'
import { toolWindowHandlers } from './tool-windows'
import { tasksWindowHandlers } from './tasks-window'
import { boardHandlers } from './board'
import { requestHandlers } from './requests'

export {
  lifecycleHandlers,
  projectHandlers,
  sessionHandlers,
  pinHandlers,
  worktreeHandlers,
  groupHandlers,
  workspaceHandlers,
  attachmentHandlers,
  turnHandlers,
  permissionHandlers,
  messagingHandlers,
  nestingHandlers,
  composerHandlers,
  sessionToolHandlers,
  changesHandlers,
  settingsHandlers,
  providerHandlers,
  projectConfigHandlers,
  osHandlers,
  fileViewerHandlers,
  reviewHandlers,
  vcsHandlers,
  timeMachineHandlers,
  terminalHandlers,
  searchHandlers,
  quitHandlers,
  updateHandlers,
  usageAnalyticsHandlers,
  smartRunHandlers,
  remoteSyncHandlers,
  phoneHandlers,
  engineHandlers,
  browserHandlers,
  computerHandlers,
  dictationHandlers,
  scheduleHandlers,
  menuHandlers,
  toolWindowHandlers,
  tasksWindowHandlers,
  boardHandlers,
  requestHandlers
}

export const HANDLER_FACTORIES: ((ctx: HandlerContext) => Partial<HandlerMap>)[] = [
  lifecycleHandlers,
  projectHandlers,
  sessionHandlers,
  pinHandlers,
  worktreeHandlers,
  groupHandlers,
  workspaceHandlers,
  attachmentHandlers,
  turnHandlers,
  permissionHandlers,
  messagingHandlers,
  nestingHandlers,
  composerHandlers,
  sessionToolHandlers,
  changesHandlers,
  settingsHandlers,
  providerHandlers,
  projectConfigHandlers,
  osHandlers,
  fileViewerHandlers,
  reviewHandlers,
  vcsHandlers,
  timeMachineHandlers,
  terminalHandlers,
  searchHandlers,
  quitHandlers,
  updateHandlers,
  usageAnalyticsHandlers,
  smartRunHandlers,
  remoteSyncHandlers,
  phoneHandlers,
  engineHandlers,
  browserHandlers,
  computerHandlers,
  dictationHandlers,
  scheduleHandlers,
  menuHandlers,
  toolWindowHandlers,
  tasksWindowHandlers,
  boardHandlers,
  requestHandlers
]

export function allHandlers(ctx: HandlerContext): HandlerMap {
  return {
    ...lifecycleHandlers(ctx),
    ...projectHandlers(ctx),
    ...sessionHandlers(ctx),
    ...pinHandlers(ctx),
    ...worktreeHandlers(ctx),
    ...groupHandlers(ctx),
    ...workspaceHandlers(ctx),
    ...attachmentHandlers(ctx),
    ...turnHandlers(ctx),
    ...permissionHandlers(ctx),
    ...messagingHandlers(ctx),
    ...nestingHandlers(ctx),
    ...composerHandlers(ctx),
    ...sessionToolHandlers(ctx),
    ...changesHandlers(ctx),
    ...settingsHandlers(ctx),
    ...providerHandlers(ctx),
    ...projectConfigHandlers(ctx),
    ...osHandlers(ctx),
    ...fileViewerHandlers(ctx),
    ...reviewHandlers(ctx),
    ...vcsHandlers(ctx),
    ...timeMachineHandlers(ctx),
    ...terminalHandlers(ctx),
    ...searchHandlers(ctx),
    ...quitHandlers(ctx),
    ...updateHandlers(ctx),
    ...usageAnalyticsHandlers(ctx),
    ...smartRunHandlers(ctx),
    ...remoteSyncHandlers(ctx),
    ...phoneHandlers(ctx),
    ...engineHandlers(ctx),
    ...browserHandlers(ctx),
    ...computerHandlers(ctx),
    ...dictationHandlers(ctx),
    ...scheduleHandlers(ctx),
    ...menuHandlers(),
    ...toolWindowHandlers(ctx),
    ...tasksWindowHandlers(ctx),
    ...boardHandlers(ctx),
    ...requestHandlers(ctx)
  }
}
