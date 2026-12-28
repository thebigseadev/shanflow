// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CommandName, ViewerWindow } from '@shared/protocol'
import type { SenderPolicy } from '../ipc/register-ipc'

const SHARED: readonly CommandName[] = [
  'getSettings',
  'getLocale',
  'gitFileLog',
  'readReviewFile',
  'readTimelineFile',
  'readImageFile',
  'openFileViewer',
  'openInBrowser',
  'saveReviewViewPrefs'
]

export const VIEWER_COMMANDS: Record<ViewerWindow, readonly CommandName[]> = {
  files: [
    ...SHARED,
    'fileViewerReady',
    'readFile',
    'watchViewerFile',
    'unwatchViewerFile',
    'listRootDir',
    'filterRootFiles',
    'ignoreRootFiles',
    'listBranchesAt',
    'diffFileWithBranch',
    'findInPage',
    'stopFindInPage',
    'mountDemo',
    'copyImage',
    'openInEditor',
    'showInFinder',
    'showInTerminal',
    'toMainWindow'
  ],
  changes: [
    ...SHARED,
    'reviewWindowReady',
    'listBranches',
    'getBranchChanges',
    'recapChanges',
    'readFileAtRef',
    'gitLog',
    'gitCommitChanges',
    'enterTimeMachine',
    'leaveTimeMachine',
    'readTimelinePointDiff',
    'requestPointGloss',
    'initGit',
    'trackFiles',
    'draftCommitMessage',
    'commitChanges',
    'pushBranch',
    'runPushFix',
    'draftPr',
    'createPr',
    'listPrParticipants',
    'openRequest',
    'countUsage'
  ]
}

const open = new Map<ViewerWindow, number>()
let notify: (open: ViewerWindow[]) => void = () => {}

export function onViewerWindows(cb: (open: ViewerWindow[]) => void): void {
  notify = cb
}

export function viewerWindowOpened(tool: ViewerWindow, senderId: number): void {
  open.set(tool, senderId)
  notify([...open.keys()])
}

export function viewerWindowClosed(tool: ViewerWindow): void {
  if (open.delete(tool)) notify([...open.keys()])
}

export function fenceViewers(others: SenderPolicy): SenderPolicy {
  const viewerOf = (senderId: number): ViewerWindow | undefined => [...open].find(([, id]) => id === senderId)?.[0]
  return {
    commandAllowed: (senderId, name) => {
      const viewer = viewerOf(senderId)
      return viewer ? VIEWER_COMMANDS[viewer].includes(name) : others.commandAllowed(senderId, name)
    },
    ptyInputAllowed: (senderId) => !viewerOf(senderId) && others.ptyInputAllowed(senderId)
  }
}
