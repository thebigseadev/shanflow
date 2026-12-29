// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { join } from 'path'
import {
  app,
  BrowserWindow,
  nativeTheme,
  shell,
  type BrowserWindowConstructorOptions,
  type Input,
  type TitleBarOverlayOptions,
  type WebContents
} from 'electron'
import { accelHeld, isQuitChord, letterOf } from './accel'
import { isAllowedExternalUrl, isSameAppDocument } from './web-containment'

export const isDev = !!process.env['ELECTRON_RENDERER_URL'] && !app.isPackaged

export const TITLEBAR_HEIGHT = 38

const GROUNDS = {
  sidebar: { dark: '#1b222b', light: '#f5f4f0' },
  panel: { dark: '#12161c', light: '#fcfcfa' },
  'card-2': { dark: '#171d25', light: '#f6f5f1' }
}
export type TitleBarGround = keyof typeof GROUNDS
const groundOf = new WeakMap<BrowserWindow, TitleBarGround>()

export function titleBarOverlay(dark: boolean, ground: TitleBarGround = 'sidebar'): TitleBarOverlayOptions {
  const height = TITLEBAR_HEIGHT - 1
  return dark
    ? { color: GROUNDS[ground].dark, symbolColor: '#9ba7b4', height }
    : { color: GROUNDS[ground].light, symbolColor: '#5b636d', height }
}

export function wearTitleBarGround(win: BrowserWindow, ground: TitleBarGround): void {
  if (process.platform !== 'win32') return
  groundOf.set(win, ground)
  win.setTitleBarOverlay(titleBarOverlay(nativeTheme.shouldUseDarkColors, ground))
}

function titleBarOptions(): BrowserWindowConstructorOptions {
  if (process.platform === 'win32')
    return { titleBarStyle: 'hidden', titleBarOverlay: titleBarOverlay(nativeTheme.shouldUseDarkColors) }
  return { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 13 } }
}

export function followThemeOnTitleBars(): void {
  if (process.platform !== 'win32') return
  nativeTheme.on('updated', () => {
    for (const w of BrowserWindow.getAllWindows())
      if (!w.isDestroyed()) w.setTitleBarOverlay(titleBarOverlay(nativeTheme.shouldUseDarkColors, groundOf.get(w)))
  })
}

export function sharedWindowOptions(): BrowserWindowConstructorOptions {
  return {
    show: false,
    ...titleBarOptions(),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1a1917' : '#f5f4f0',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  }
}

export function keepAppWindowsUnzoomed(): void {
  app.on('web-contents-created', (_e, wc) => {
    if (wc.getType() === 'window') wc.on('did-navigate', () => wc.setZoomFactor(1))
  })
}

export function blockReloadAccelerators(wc: WebContents, onBlocked?: (input: Input) => void): void {
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || !accelHeld(input) || letterOf(input) !== 'r') return
    e.preventDefault()
    onBlocked?.(input)
  })
}

export function quitOnCtrlQ(wc: WebContents): void {
  wc.on('before-input-event', (e, input) => {
    if (!isQuitChord(input)) return
    e.preventDefault()
    app.quit()
  })
}

export function containNavigation(wc: WebContents): void {
  wc.on('will-navigate', (e, url) => {
    if (!isSameAppDocument(wc.getURL(), url)) e.preventDefault()
  })
}

export function openLinksExternally(wc: WebContents): void {
  containNavigation(wc)
  wc.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
}

export function revealWindow(win: BrowserWindow): boolean {
  if (process.env.E2E_HEADLESS === '1') {
    win.setOpacity(0)
    win.setIgnoreMouseEvents(true)
    win.showInactive()
    return true
  }
  win.show()
  return false
}
