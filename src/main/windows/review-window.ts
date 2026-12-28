// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'path'
import { BrowserWindow } from 'electron'
import { CHANNELS, type ReviewChanges, type SessionWorktree } from '@shared/protocol'
import type { SessionManager } from '../session/session-manager'
import {
  blockReloadAccelerators,
  isDev,
  openLinksExternally,
  quitOnCtrlQ,
  revealWindow,
  sharedWindowOptions
} from './window-shared'
import { forwardAppChords } from '../menu/forward-app-chords'
import { viewerWindowClosed, viewerWindowOpened } from './viewer-windows'
import { TOOL_WINDOW_MIN } from './tool-window-size'

let reviewWindow: BrowserWindow | null = null
let reviewReady = false
let reviewSessionId: string | null = null
let pendingReviewSnapshot: ReviewChanges | null = null
let lastReviewChanges: ReviewChanges | null = null
let reviewWatchRelease: (() => void) | null = null

export interface ReviewWindowDeps {
  manager(): SessionManager
  sessionCwd(sessionId: string): string | null
  acquireWatch(cwd: string, onDirty: () => void): () => void
  noteTurnSettled(projectId: string): void
  sessionProjectId(sessionId: string): string | undefined
}

let deps: ReviewWindowDeps

export function wireReviewWindow(d: ReviewWindowDeps): void {
  deps = d
}

export function getReviewWindow(): BrowserWindow | null {
  return reviewWindow
}

function createReviewWindow(): void {
  reviewWindow = new BrowserWindow({
    ...sharedWindowOptions(),
    width: 1100,
    height: 820,
    minWidth: TOOL_WINDOW_MIN.width,
    minHeight: TOOL_WINDOW_MIN.height
  })

  blockReloadAccelerators(reviewWindow.webContents)
  forwardAppChords(reviewWindow, 'review')
  quitOnCtrlQ(reviewWindow.webContents)
  reviewWindow.once('ready-to-show', () => {
    if (reviewWindow) revealWindow(reviewWindow)
  })
  viewerWindowOpened('changes', reviewWindow.webContents.id)
  reviewWindow.on('closed', () => {
    viewerWindowClosed('changes')
    reviewWindow = null
    reviewReady = false
    reviewSessionId = null
    pendingReviewSnapshot = null
    reviewWatchRelease?.()
    reviewWatchRelease = null
  })

  openLinksExternally(reviewWindow.webContents)

  if (isDev) {
    reviewWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/review.html`)
  } else {
    reviewWindow.loadFile(join(__dirname, '../renderer/review.html'))
  }
}

function projectNameFor(sessionId: string): string {
  const manager = deps.manager()
  const session = manager.listSessions().find((s) => s.id === sessionId)
  if (!session) return ''
  return manager.projectAdmin.listProjects().find((p) => p.id === session.projectId)?.name ?? ''
}

function worktreeFor(sessionId: string): SessionWorktree | undefined {
  return deps.manager().listSessions().find((s) => s.id === sessionId)?.worktree
}

function pushReviewChanges(payload: ReviewChanges): void {
  if (payload.sessionId !== reviewSessionId) return
  lastReviewChanges = { ...payload, file: undefined }
  if (reviewWindow && reviewReady && !reviewWindow.webContents.isDestroyed()) {
    reviewWindow.webContents.send(CHANNELS.reviewChanges, payload)
  } else {
    pendingReviewSnapshot = payload
  }
}

export function onReviewSignal(sessionId: string, phase: 'start' | 'recompute'): void {
  if (phase === 'start') flipReviewTurnRunning(sessionId, true)
  else {
    void pushReviewSnapshot(sessionId, false)
    const projectId = deps.sessionProjectId(sessionId)
    if (projectId) deps.noteTurnSettled(projectId)
  }
}

function flipReviewTurnRunning(sessionId: string, turnRunning: boolean): void {
  if (reviewSessionId !== sessionId) return
  const last = lastReviewChanges
  if (!last || last.sessionId !== sessionId || last.turnRunning === turnRunning) return
  pushReviewChanges({ ...last, turnRunning })
}

async function pushReviewSnapshot(sessionId: string, turnRunning: boolean): Promise<void> {
  if (!reviewWindow || reviewSessionId !== sessionId) return
  const manager = deps.manager()
  let summary
  let vcs
  try {
    ;[summary, vcs] = await Promise.all([manager.vcs.getChanges(sessionId), manager.vcs.probeVcs(sessionId)])
  } catch {
    return
  }
  if (reviewSessionId !== sessionId) return
  pushReviewChanges({
    sessionId,
    projectName: projectNameFor(sessionId),
    summary,
    vcs,
    turnRunning,
    worktree: worktreeFor(sessionId)
  })
}

export async function openReviewWindow(sessionId: string, file?: string): Promise<void> {
  const manager = deps.manager()
  const rebinding = reviewSessionId !== sessionId
  reviewSessionId = sessionId
  if (rebinding) {
    pendingReviewSnapshot = null
  }
  if (!reviewWindow) {
    createReviewWindow()
  } else {
    if (reviewWindow.isMinimized()) reviewWindow.restore()
    reviewWindow.focus()
  }
  bindReviewWatch(sessionId)
  let summary
  let vcs
  try {
    ;[summary, vcs] = await Promise.all([manager.vcs.getChanges(sessionId), manager.vcs.probeVcs(sessionId)])
  } catch {
    return
  }
  if (reviewSessionId !== sessionId) return
  pushReviewChanges({
    sessionId,
    projectName: projectNameFor(sessionId),
    summary,
    vcs,
    turnRunning: manager.hasActiveTurn(sessionId),
    worktree: worktreeFor(sessionId),
    file
  })
}

export function markReviewWindowReady(): void {
  reviewReady = true
  const p = pendingReviewSnapshot
  if (p && reviewWindow && !reviewWindow.webContents.isDestroyed() && p.sessionId === reviewSessionId) {
    reviewWindow.webContents.send(CHANNELS.reviewChanges, p)
  }
  pendingReviewSnapshot = null
}

export function reviewBoundSessionId(): string | null {
  return reviewSessionId
}

export function closeReviewWindowIfBound(sessionId: string): void {
  if (reviewWindow && reviewSessionId === sessionId) reviewWindow.close()
}

export function closeReviewWindow(): void {
  reviewWindow?.close()
}

function bindReviewWatch(sessionId: string): void {
  reviewWatchRelease?.()
  const cwd = deps.sessionCwd(sessionId)
  reviewWatchRelease = cwd
    ? deps.acquireWatch(cwd, () => {
        if (reviewSessionId === sessionId && !deps.manager().hasActiveTurn(sessionId)) {
          void pushReviewSnapshot(sessionId, false)
        }
      })
    : null
}
