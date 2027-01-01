// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'path'
import { BrowserWindow, type WebContents } from 'electron'
import { CHANNELS, type FileOpenRequest, type FindInPageOptions, type ViewerProject } from '@shared/protocol'
import { SenderFileWatchers } from '../file-viewer/viewer-watch'
import { admitDemo, containDemo } from '../file-viewer/demo-guest'
import {
  blockReloadAccelerators,
  isDev,
  openLinksExternally,
  quitOnCtrlQ,
  revealWindow,
  sharedWindowOptions,
  wearTitleBarGround
} from './window-shared'
import { forwardAppChords } from '../menu/forward-app-chords'
import { viewerWindowClosed, viewerWindowOf, viewerWindowOpened, viewerWindowShows } from './viewer-windows'
import { TOOL_WINDOW_MIN } from './tool-window-size'
import { keepViewerFrame, viewerFrame } from './viewer-frames'
import { logPanelWindow } from './renderer-log'
import { ViewerGitFeed, type ViewerGitDeps } from './viewer-git'

let fileViewerWindow: BrowserWindow | null = null
let shownPage: WebContents | null = null
let viewerReady = false
let pendingOpen: FileOpenRequest | null = null
let shownProject: ViewerProject | undefined
let shownFile: FileOpenRequest | null = null

let git: ViewerGitFeed

export function wireFileViewerWindow(deps: ViewerGitDeps): void {
  git = new ViewerGitFeed(deps, (g) => fileViewerWindow?.webContents.send(CHANNELS.viewerGit, g))
}

const fileWatchers = new SenderFileWatchers(CHANNELS.fileChanged)

export function getFileViewerWindow(): BrowserWindow | null {
  return fileViewerWindow
}

function createFileViewerWindow(): void {
  const base = sharedWindowOptions()
  fileViewerWindow = new BrowserWindow({
    ...base,
    webPreferences: { ...base.webPreferences, webviewTag: true },
    ...viewerFrame('files', { width: TOOL_WINDOW_MIN.width, height: 820 })
  })
  keepViewerFrame('files', fileViewerWindow)
  wearTitleBarGround(fileViewerWindow, 'card-2')

  hardenWebviewAttach(fileViewerWindow.webContents)
  blockReloadAccelerators(fileViewerWindow.webContents)
  forwardAppChords(fileViewerWindow, 'viewer')
  quitOnCtrlQ(fileViewerWindow.webContents)
  fileViewerWindow.once('ready-to-show', surfaceFileViewer)
  reportFinds(fileViewerWindow.webContents)
  viewerWindowOpened('files', fileViewerWindow.webContents.id)
  fileViewerWindow.on('closed', () => {
    viewerWindowClosed('files')
    fileViewerWindow = null
    viewerReady = false
    pendingOpen = null
    shownFile = null
    git.stop()
  })

  openLinksExternally(fileViewerWindow.webContents)
  logPanelWindow(fileViewerWindow.webContents)

  if (isDev) {
    fileViewerWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/fileviewer.html`)
  } else {
    fileViewerWindow.loadFile(join(__dirname, '../renderer/fileviewer.html'))
  }
}

function hardenWebviewAttach(wc: WebContents): void {
  wc.on('will-attach-webview', (event, webPreferences, params) => {
    if (!admitDemo(webPreferences, params)) event.preventDefault()
  })
  wc.on('did-attach-webview', (_e, guest) => {
    containDemo(guest)
    reportFinds(guest)
    shownPage = guest
    guest.once('destroyed', () => {
      if (shownPage === guest) shownPage = null
    })
  })
}

function reportFinds(wc: WebContents): void {
  wc.on('found-in-page', (_e, { matches, activeMatchOrdinal }) =>
    fileViewerWindow?.webContents.send(CHANNELS.findResult, { matches, activeMatchOrdinal })
  )
}

function surfaceFileViewer(): void {
  if (!fileViewerWindow) return
  if (revealWindow(fileViewerWindow)) return
  if (fileViewerWindow.isMinimized()) fileViewerWindow.restore()
  fileViewerWindow.show()
  fileViewerWindow.focus()
}

export function closeFileViewerOf(projectId: string): void {
  if (viewerWindowOf('files') === projectId) fileViewerWindow?.close()
}

export function renameFilesProject(projectId: string, name: string): void {
  if (viewerWindowOf('files') !== projectId || !shownProject) return
  shownProject = { ...shownProject, name }
  fileViewerWindow?.webContents.send(CHANNELS.fileOpen, { project: shownProject } satisfies FileOpenRequest)
}

export function openFileViewer(req: FileOpenRequest): void {
  const opens = !fileViewerWindow
  if (opens) createFileViewerWindow()
  if (req.project) viewerWindowShows('files', (shownProject = req.project).id)
  if (!fileViewerWindow || opens) {
    pendingOpen = req
    return
  }
  surfaceFileViewer()
  if (viewerReady) {
    deliver(fileViewerWindow, req)
  } else {
    pendingOpen = req
  }
}

function deliver(win: BrowserWindow, req: FileOpenRequest): void {
  if (req.path) shownFile = req
  win.webContents.send(CHANNELS.fileOpen, req)
  if (req.project?.sessionId) git.show(req.project.sessionId)
}

export function markViewerReady(): void {
  const req = pendingOpen ?? (viewerReady ? { ...shownFile, project: shownProject } : null)
  viewerReady = true
  if (req && fileViewerWindow) deliver(fileViewerWindow, req)
  pendingOpen = null
}

export function findInViewer(text: string, options?: FindInPageOptions): void {
  if (text) (shownPage ?? fileViewerWindow?.webContents)?.findInPage(text, options)
}

export function stopFindInViewer(): void {
  for (const wc of [shownPage, fileViewerWindow?.webContents]) wc?.stopFindInPage('clearSelection')
}

export function watchViewerFile(path: string, sender: WebContents): void {
  fileWatchers.watch(path, sender)
}

export function unwatchViewerFile(path: string, sender: WebContents): void {
  fileWatchers.unwatch(path, sender)
}
