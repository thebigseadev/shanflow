// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'path'
import { BrowserWindow, type WebContents } from 'electron'
import { CHANNELS, type FileOpenRequest, type FindInPageOptions } from '@shared/protocol'
import { SenderFileWatchers } from '../file-viewer/viewer-watch'
import { admitDemo, containDemo } from '../file-viewer/demo-guest'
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

let fileViewerWindow: BrowserWindow | null = null
let shownPage: WebContents | null = null
let viewerReady = false
let pendingOpen: FileOpenRequest | null = null

const fileWatchers = new SenderFileWatchers(CHANNELS.fileChanged)

export function getFileViewerWindow(): BrowserWindow | null {
  return fileViewerWindow
}

function createFileViewerWindow(): void {
  const base = sharedWindowOptions()
  fileViewerWindow = new BrowserWindow({
    ...base,
    webPreferences: { ...base.webPreferences, webviewTag: true },
    width: TOOL_WINDOW_MIN.width,
    height: 820,
    minWidth: TOOL_WINDOW_MIN.width,
    minHeight: TOOL_WINDOW_MIN.height
  })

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
  })

  openLinksExternally(fileViewerWindow.webContents)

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

export function openFileViewer(req: FileOpenRequest): void {
  if (!fileViewerWindow) {
    pendingOpen = req
    createFileViewerWindow()
    return
  }
  surfaceFileViewer()
  if (viewerReady) {
    fileViewerWindow.webContents.send(CHANNELS.fileOpen, req)
  } else {
    pendingOpen = req
  }
}

export function markViewerReady(): void {
  viewerReady = true
  if (pendingOpen && fileViewerWindow) {
    fileViewerWindow.webContents.send(CHANNELS.fileOpen, pendingOpen)
  }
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
