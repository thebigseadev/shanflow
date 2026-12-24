// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'path'
import { app, BrowserWindow, nativeImage, Notification } from 'electron'
import { CHANNELS, type AgentEvent, type PtyData } from '@shared/protocol'
import { AttentionTracker } from '../platform/attention'
import { EmitGate, isRendererReload } from '../platform/emit-gate'
import { logger } from '../platform/logger'
import { isDev, openLinksExternally, quitOnCtrlQ, sharedWindowOptions } from './window-shared'
import { CrashLoopTracker, memoryNote, pickRendererMemory, type RendererMemory } from './web-containment'
import { CrashRecord } from './crash-record'
import { askAfterCrashes, askingAfterCrashes } from './crash-message'
import { LiveTaskLedger } from './live-task-ledger'
import { OpenGateLedger } from './open-gate-ledger'
import { onViewerWindows } from './viewer-windows'
import { routeAppCommands } from '../menu/app-command'
import { mainT } from '../i18n/main-translator'
import { ShownSession } from './shown-session'

const rlog = logger('renderer')
const wlog = logger('window')

const WAITING_OVERLAY =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAdElEQVR4nGO4ucSRgRKMTVAEiKOBuBeIl0NxL1RMhJABzlANP4D4Pxr+AZVzxmUASOIgFo3o+CCyIcjOXk6EZhheDvMOzIBoHM7GhX9A9cAN6CVBMwz3IhtAivORvUE9Ayj2AsWBSHE0UpyQqJKUqZKZSMYAyOpM22OkgjYAAAAASUVORK5CYII='

let mainWindow: BrowserWindow | null = null
const crashLoop = new CrashLoopTracker()
const crashRecord = new CrashRecord()
const MEMORY_SAMPLE_MS = 15_000
let rendererMemory: RendererMemory | undefined
let memoryTimer: NodeJS.Timeout | undefined
let windowClosing = false
let rendererDead = false
const emitGate = new EmitGate(
  (event) => {
    if (windowClosing || !mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return
    mainWindow.webContents.send(CHANNELS.event, event)
  },
  (message) => rlog.warn(message)
)

const liveTasks = new LiveTaskLedger()
const openGates = new OpenGateLedger()
export const shownSession = new ShownSession()

let shapeEvent = (event: AgentEvent): AgentEvent => event

let phone: { observe(event: AgentEvent): void } = { observe: () => undefined }

export function observeForPhone(sink: { observe(event: AgentEvent): void }): void {
  phone = sink
}

export function shapeEvents(shape: (event: AgentEvent) => AgentEvent): void {
  const before = shapeEvent
  shapeEvent = (event) => shape(before(event))
}

export function emit(raw: AgentEvent): void {
  const event = shapeEvent(raw)
  attention.observe(event)
  phone.observe(event)
  liveTasks.observe(event)
  openGates.observe(event)
  emitGate.emit(event)
}

onViewerWindows((open) => emit({ type: 'toolWindows.viewers', open }))

export function markRendererReady(): void {
  rendererDead = false
  emitGate.markReady([...liveTasks.snapshot(), ...openGates.snapshot()])
  hooks.onRendererReady()
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

export function hasLiveMainWindow(): boolean {
  return !!mainWindow && !mainWindow.isDestroyed() && !rendererDead
}

export function showSession(sessionId: string | undefined): void {
  reopenMainWindow('notice click')
  if (sessionId) emit({ type: 'attention.open', sessionId })
}

export function reopenMainWindow(why: string): void {
  wlog.info(`main window raised: ${why}`)
  if (askingAfterCrashes()) return
  if (!mainWindow) {
    createWindow()
    return
  }
  if (rendererDead) mainWindow.webContents.reload()
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

export function runInMainWindow(id: string, workspaceId?: string): void {
  reopenMainWindow(`command ${id}`)
  emit({ type: 'menu.command', id, ...(workspaceId ? { workspaceId } : {}) })
}

const notices = new Set<Notification>()

const attention = new AttentionTracker({
  setBadge(count) {
    if (process.env.E2E_HEADLESS === '1') return
    if (process.platform === 'win32') {
      if (!mainWindow || mainWindow.isDestroyed()) return
      mainWindow.setOverlayIcon(
        count > 0 ? nativeImage.createFromDataURL(WAITING_OVERLAY) : null,
        count > 0 ? mainT().t('main.notice.waiting.badge', { count }) : ''
      )
      return
    }
    app.setBadgeCount(count)
  },
  isWindowFocused: () =>
    process.env.E2E_HEADLESS === '1' ||
    !mainWindow ||
    mainWindow.isDestroyed() ||
    mainWindow.isFocused(),
  notify(body, onClick) {
    if (!hooks.notifyOnNeedsYouEnabled()) return
    if (!Notification.isSupported()) return
    const n = new Notification({ title: mainT().t('main.notice.waiting.title'), body })
    notices.add(n)
    n.on('click', () => {
      notices.delete(n)
      onClick()
    })
    n.show()
  },
  sessionTitle: (sessionId) => hooks.sessionTitle(sessionId),
  openSession(sessionId) {
    showSession(sessionId)
  }
})

export function pushPtyData(msg: PtyData): boolean {
  if (windowClosing || !mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return false
  mainWindow.webContents.send(CHANNELS.ptyData, msg)
  return true
}

export interface MainWindowHooks {
  onClosed(): void
  onRendererReload(): void
  notifyOnNeedsYouEnabled(): boolean
  sessionTitle(sessionId: string): string | undefined
  onWebContents(wc: Electron.WebContents): void
  onRendererReady(): void
  holdClose(): boolean
  machineEnding(): void
}

let hooks: MainWindowHooks

export function wireMainWindow(h: MainWindowHooks): void {
  hooks = h
  crashRecord.watchGraphics()
}

function closeOtherWindows(): void {
  for (const w of BrowserWindow.getAllWindows()) if (w !== mainWindow && !w.isDestroyed()) w.close()
}

function sampleRendererMemory(): void {
  if (!mainWindow || mainWindow.webContents.isDestroyed()) return
  const pid = mainWindow.webContents.getOSProcessId()
  rendererMemory = pickRendererMemory(app.getAppMetrics(), pid, Date.now()) ?? rendererMemory
}

function onRendererGone(details: Electron.RenderProcessGoneDetails): void {
  emitGate.suspend()
  shownSession.set(null)
  const now = Date.now()
  crashRecord.rendererGone(details, memoryNote(rendererMemory, now), now)
  rendererMemory = undefined
  if (details.reason === 'clean-exit') return
  if (!crashLoop.shouldReload(Date.now())) {
    rlog.error('renderer crash loop — not reloading; relaunch required')
    rendererDead = true
    crashLoop.clear()
    void askAfterCrashes(mainWindow!, crashRecord.everLoaded, () => reopenMainWindow('try again after crashes'))
    return
  }
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.reload()
  }
}

export function createWindow(): void {
  const e2eHeadless = process.env.E2E_HEADLESS === '1'
  windowClosing = false
  rendererDead = false
  emitGate.reset()
  const shared = sharedWindowOptions()
  mainWindow = new BrowserWindow({
    ...shared,
    width: 1240,
    height: 820,
    minWidth: 880,
    minHeight: 560,
    webPreferences: {
      ...shared.webPreferences,
      webviewTag: true,
      ...(e2eHeadless ? { backgroundThrottling: false } : {})
    }
  })

  crashRecord.windowCreated(mainWindow.webContents)
  hooks.onWebContents(mainWindow.webContents)
  quitOnCtrlQ(mainWindow.webContents)
  routeAppCommands(mainWindow, (id) => emit({ type: 'menu.command', id }))
  if (e2eHeadless) {
    mainWindow.setOpacity(0)
    mainWindow.setIgnoreMouseEvents(true)
  }
  mainWindow.once('ready-to-show', () => {
    if (e2eHeadless) mainWindow?.showInactive()
    else mainWindow?.show()
  })
  mainWindow.on('query-session-end', () => hooks.machineEnding())
  mainWindow.on('close', (e) => {
    const quits = process.platform !== 'darwin'
    if (quits && hooks.holdClose()) {
      e.preventDefault()
      return
    }
    windowClosing = true
    closeOtherWindows()
  })
  mainWindow.on('closed', () => {
    clearInterval(memoryTimer)
    mainWindow = null
    emitGate.close()
    shownSession.set(null)
    hooks.onClosed()
  })
  let loaded = false
  mainWindow.webContents.on('did-start-navigation', (details) => {
    if (isRendererReload(details)) {
      crashRecord.loadBegan()
      emitGate.suspend()
      shownSession.set(null)
      if (loaded) hooks.onRendererReload()
      loaded = true
    }
  })
  mainWindow.webContents.on('render-process-gone', (_e, details) => onRendererGone(details))
  memoryTimer = setInterval(sampleRendererMemory, MEMORY_SAMPLE_MS)
  memoryTimer.unref()
  mainWindow.webContents.on('console-message', (...a: unknown[]) => {
    const d = a[1]
    let level: string | number = ''
    let message = ''
    let loc = ''
    if (d && typeof d === 'object') {
      const o = d as { level?: string; message?: string; lineNumber?: number; sourceId?: string }
      level = o.level ?? ''
      message = o.message ?? ''
      loc = `${o.sourceId ?? ''}:${o.lineNumber ?? ''}`
    } else {
      level = (a[1] as number) ?? 0
      message = (a[2] as string) ?? ''
      loc = `${(a[4] as string) ?? ''}:${(a[3] as number) ?? ''}`
    }
    if (level === 'error' || level === 3) rlog.error(`[renderer] ${message}  (${loc})`)
    else if (level === 'warning' || level === 2) rlog.warn(`[renderer] ${message}  (${loc})`)
  })

  openLinksExternally(mainWindow.webContents)

  if (isDev) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']!)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}
