// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'path'
import { app, BrowserWindow, type Input, type WebContents, type WebPreferences } from 'electron'
import { CHANNELS, type ToolPush, type ToolWindowTool } from '@shared/protocol'
import type { ToolWindowEnd, ToolWindowFocus, ToolWindowFrame, ToolWindowHandle, ToolWindowHost, ToolWindowOpenRequest } from '../ports'
import { getMainWindow } from './main-window'
import { logPanelWindow } from './renderer-log'
import { blockReloadAccelerators, isDev, openLinksExternally, revealWindow, sharedWindowOptions } from './window-shared'
import { TOOL_WINDOW_MIN } from './tool-window-size'
import { openingFrame } from './opening-frame'

const isHeadless = (): boolean => process.env.E2E_HEADLESS === '1'

const PRESS_AFTER_FOCUS_MS = 1000

class ElectronToolWindow implements ToolWindowHandle {
  public readonly id: number

  public constructor(private readonly win: BrowserWindow) {
    this.id = win.webContents.id
  }

  public raise(focus: ToolWindowFocus = 'focus'): void {
    if (this.win.isDestroyed()) return
    if (this.win.isMinimized()) this.win.restore()
    if (isHeadless()) return
    if (focus === 'quiet') {
      this.win.showInactive()
      this.win.moveTop()
      return
    }
    this.win.show()
    this.win.focus()
  }

  public close(): void {
    if (!this.win.isDestroyed()) this.win.close()
  }

  public push(push: ToolPush): void {
    if (this.win.isDestroyed() || this.win.webContents.isDestroyed()) return
    this.win.webContents.send(CHANNELS.toolPush, push)
  }
}

export interface ElectronToolWindowOptions {
  webPreferences?: WebPreferences
  blockedKey?(input: Input): void
  wire?(wc: WebContents): void
}

export class ElectronToolWindowHost implements ToolWindowHost {
  private focusedId: number | null = null
  private lostToMainId: number | null = null
  private lostAt = 0

  public constructor(private readonly options: Partial<Record<ToolWindowTool, ElectronToolWindowOptions>> = {}) {
    app.on('browser-window-focus', (_e, win) => this.noteFocus(win))
  }

  public open(request: ToolWindowOpenRequest, end: ToolWindowEnd): ToolWindowHandle {
    const own = this.options[request.tool] ?? {}
    const shared = sharedWindowOptions()
    const win = new BrowserWindow({
      ...shared,
      ...openingFrame(request),
      minWidth: TOOL_WINDOW_MIN.width,
      minHeight: TOOL_WINDOW_MIN.height,
      webPreferences: { ...shared.webPreferences, ...own.webPreferences }
    })
    blockReloadAccelerators(win.webContents, own.blockedKey)
    own.wire?.(win.webContents)
    openLinksExternally(win.webContents)
    logPanelWindow(win.webContents)
    win.once('ready-to-show', () => revealWindow(win))
    let frame: ToolWindowFrame = win.getBounds()
    win.on('close', () => {
      frame = win.getBounds()
      end.closing()
    })
    win.on('closed', () => end.closed(frame))
    if (isDev) void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/${request.page}#${request.tool}`)
    else void win.loadFile(join(__dirname, `../renderer/${request.page}`), { hash: request.tool })
    return new ElectronToolWindow(win)
  }

  public lostFocusToMain(): number | null {
    return Date.now() - this.lostAt < PRESS_AFTER_FOCUS_MS ? this.lostToMainId : null
  }

  private noteFocus(win: BrowserWindow): void {
    const id = win.webContents.id
    if (win === getMainWindow() && this.focusedId !== null && this.focusedId !== id) {
      this.lostToMainId = this.focusedId
      this.lostAt = Date.now()
    }
    this.focusedId = id
  }
}
