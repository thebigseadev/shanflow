// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { BrowserWindow, clipboard, screen, type NativeImage, type WebContents } from 'electron'
import type { BrowserFindResult } from '@shared/protocol'
import type {
  CaptureRect,
  CapturedImage,
  CdpChannel,
  GuestFindOptions,
  GuestHandle,
  GuestInput,
  GuestKeyEvent,
  GuestNav,
  NavOutcome
} from '../guest-driver'
import type { NetworkLog, TrafficRow } from '../net/network-log'
import { withTimeout } from '../abort'
import { loadError, shownUrl } from '../project-url'
import { logger } from '../../platform/logger'

const MAX_SHOT_EDGE = 1568
const JPEG_QUALITY = 80
const SYNTHETIC_TAIL_MS = 100
const ERR_ABORTED = -3
const FIND_MS = 1000
const CAPTURE_MS = 15_000
const CAPTURE_TRIES = 15
const CAPTURE_RETRY_MS = 200
const ANNOTATE_WORLD = 1001

export class ElectronGuestHandle implements GuestHandle {
  public readonly cdp: CdpChannel
  private readonly ours: Record<GuestInput, number> = { mouse: 0, keys: 0 }

  public constructor(
    private readonly wc: WebContents,
    private readonly log: Pick<NetworkLog, 'rows'>,
    private readonly address: (url: string) => string = (url) => url
  ) {
    this.cdp = debuggerChannel(wc)
  }

  public isSynthetic(input: GuestInput): boolean {
    return this.ours[input] > 0
  }

  public async synthetic<T>(input: GuestInput, fn: () => Promise<T>): Promise<T> {
    this.ours[input]++
    try {
      return await fn()
    } finally {
      setTimeout(() => this.ours[input]--, SYNTHETIC_TAIL_MS)
    }
  }

  public focusedOrigin(): string | undefined {
    return this.wc.focusedFrame?.origin
  }

  public find(text: string, options: GuestFindOptions): Promise<BrowserFindResult> {
    return new Promise((resolve) => {
      let last: BrowserFindResult = { active: 0, matches: 0 }
      const done = (): void => {
        clearTimeout(timer)
        this.wc.off('found-in-page', heard)
        resolve(last)
      }
      const heard = (_e: unknown, r: Electron.Result): void => {
        if (r.requestId !== requestId) return
        const area = r.selectionArea?.width ? r.selectionArea : last.box
        last = { active: r.activeMatchOrdinal, matches: r.matches, ...(area ? { box: area } : {}) }
        if (r.finalUpdate) done()
      }
      const timer = setTimeout(done, FIND_MS)
      this.wc.on('found-in-page', heard)
      const requestId = this.wc.findInPage(text, options)
    })
  }

  public stopFind(): void {
    if (!this.wc.isDestroyed()) this.wc.stopFindInPage('clearSelection')
  }

  public print(): void {
    this.wc.print({ silent: false, printBackground: true }, () => {})
  }

  public muteNativeDialogs(): () => void {
    const native = this.wc.listeners('-run-dialog') as Array<() => void>
    this.wc.removeAllListeners('-run-dialog')
    return () => {
      for (const listener of native) this.wc.on('-run-dialog' as 'destroyed', listener)
    }
  }

  public inWorld(code: string): Promise<unknown> {
    return this.wc.executeJavaScriptInIsolatedWorld(ANNOTATE_WORLD, [{ code }])
  }

  public insertText(text: string): Promise<void> {
    return this.wc.insertText(text)
  }

  public sendKey(event: GuestKeyEvent): void {
    this.wc.sendInputEvent(event)
  }

  public pasteText(): Promise<void> {
    return this.wc.insertText(clipboard.readText())
  }

  public async capture(rect?: CaptureRect, maxEdge?: number): Promise<CapturedImage | undefined> {
    const image = await withTimeout(this.shoot(rect), CAPTURE_MS, () => this.noFrame(`no frame in ${CAPTURE_MS} ms`))
    if (!image || image.isEmpty()) return undefined
    const sized = fitImage(image, maxEdge ?? MAX_SHOT_EDGE, rect || maxEdge ? 1 : this.pixelRatio())
    const { width, height } = sized.getSize()
    return { jpeg: sized.toJPEG(JPEG_QUALITY).toString('base64'), width, height }
  }

  public navigate(to: GuestNav): Promise<NavOutcome> {
    const start = this.starter(to)
    if (!start) return Promise.resolve({ ok: true })
    const settled = this.settled()
    start()
    return settled
  }

  public historyUrl(step: 'back' | 'forward'): string | undefined {
    const index = this.stepIndex(step)
    return index === undefined ? undefined : shownUrl(this.wc.navigationHistory.getEntryAtIndex(index).url)
  }

  public traffic(): readonly TrafficRow[] {
    return this.log.rows(this.wc.id)
  }

  public setBackgroundThrottling(allowed: boolean): void {
    if (!this.wc.isDestroyed()) this.wc.setBackgroundThrottling(allowed)
  }

  private async shoot(rect: CaptureRect | undefined, tries = CAPTURE_TRIES): Promise<NativeImage | undefined> {
    try {
      return await (rect ? this.wc.capturePage(rect) : this.wc.capturePage())
    } catch (err) {
      if (tries === 1) return this.noFrame(String(err))
      await new Promise((resolve) => setTimeout(resolve, CAPTURE_RETRY_MS))
      return this.shoot(rect, tries - 1)
    }
  }

  private noFrame(why: string): undefined {
    const win = this.window()
    logger('browser').warn(`capture: ${why} (window shown ${win?.isVisible()}, minimized ${win?.isMinimized()})`)
    return undefined
  }

  public visible(): boolean {
    const win = this.window()
    return !!win && win.isVisible() && !win.isMinimized()
  }

  private pixelRatio(): number {
    const win = this.window()
    return win ? screen.getDisplayMatching(win.getBounds()).scaleFactor : 1
  }

  private window(): BrowserWindow | null {
    const host = this.wc.hostWebContents
    return host && !host.isDestroyed() ? BrowserWindow.fromWebContents(host) : null
  }

  private starter(to: GuestNav): (() => void) | undefined {
    const wc = this.wc
    const history = wc.navigationHistory
    if (typeof to === 'object') return () => void wc.loadURL(this.address(to.url)).catch(() => {})
    switch (to) {
      case 'back':
      case 'forward': {
        const index = this.stepIndex(to)
        return index === undefined ? undefined : () => history.goToIndex(index)
      }
      case 'reload':
        return () => wc.reload()
      case 'settle':
        return wc.isLoading() ? () => {} : undefined
    }
  }

  private stepIndex(step: 'back' | 'forward'): number | undefined {
    const history = this.wc.navigationHistory
    const index = history.getActiveIndex() + (step === 'back' ? -1 : 1)
    return index >= 0 && index < history.length() ? index : undefined
  }

  private settled(): Promise<NavOutcome> {
    return new Promise((resolve) => {
      const done = (outcome: NavOutcome): void => {
        this.wc.off('did-stop-loading', stopped)
        this.wc.off('did-fail-load', failed)
        this.wc.off('did-navigate-in-page', inPage)
        resolve(outcome)
      }
      const stopped = (): void => done({ ok: true })
      const failed = (...[, code, reason, url, isMainFrame]: [unknown, number, string, string, boolean]): void => {
        if (isMainFrame && code !== ERR_ABORTED) done({ ok: false, reason: loadError(url, reason) })
      }
      const inPage = (_e: unknown, _url: string, isMainFrame: boolean): void => {
        if (isMainFrame) done({ ok: true })
      }
      this.wc.on('did-stop-loading', stopped)
      this.wc.on('did-fail-load', failed)
      this.wc.on('did-navigate-in-page', inPage)
    })
  }
}

function fitImage(image: NativeImage, maxEdge: number, ratio: number): NativeImage {
  const { width, height } = image.getSize()
  const scale = Math.min(1 / ratio, maxEdge / Math.max(width, height))
  return scale < 1 ? image.resize({ width: Math.round(width * scale), quality: 'good' }) : image
}

function debuggerChannel(wc: WebContents): CdpChannel {
  const dbg = wc.debugger
  return {
    attach: () => dbg.attach('1.3'),
    detach: () => {
      if (!wc.isDestroyed() && dbg.isAttached()) dbg.detach()
    },
    attachedNow: () => !wc.isDestroyed() && dbg.isAttached(),
    send: <T>(method: string, params?: object): Promise<T> => dbg.sendCommand(method, params) as Promise<T>,
    onEvent: (cb) => {
      const listener = (_e: unknown, method: string, params: unknown): void => cb(method, params)
      dbg.on('message', listener)
      return () => {
        dbg.off('message', listener)
      }
    }
  }
}
