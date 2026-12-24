// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { bySession } from '../../components/browser/state/pages'
import type { ChromeExtensionStatus, InAppPlacement } from '@shared/protocol'
import type { State } from '../types'
import { browserOnScreen, browserShownId, panelOpen } from '../dock-visibility'
import { browserSlot } from '../../components/browser/browserSlot'
import type { EventHandlers, EventOf, Slice } from './kit'
import { createExtensionAskSlice, extensionAskEvents, type ExtensionAskSlice } from './extension-ask'

const api = window.api

export interface BrowserSlice extends ExtensionAskSlice {
  browserFull: boolean
  browserFloat: boolean
  browserPop: boolean
  browserFlash: number
  chromeExtension: ChromeExtensionStatus | null
  browserOwnNames: Record<string, string>

  hydrateBrowser(): Promise<void>
  hydrateChromeExtension(): Promise<void>
  hydrateBrowserOwnNames(profiles: string, again: boolean): Promise<void>
  toggleBrowser(): void
  closeBrowser(): void
  focusBrowserAddress(): void
  setBrowserFull(full: boolean): void
  placeBrowser(at: BrowserPlacement): void
  openBrowserAtFront(): void
  openLinkInBrowser(sessionId: string, url: string): Promise<boolean>
  snapshotBrowserPage(pageId: string): Promise<void>
}

export type BrowserPlacement = InAppPlacement | 'popover'

const revealBrowser = (s: State): void => s.summonTool('browser')

let ownNamesOf = ''

export const createBrowserSlice: Slice<BrowserSlice> = (set, get, store) => ({
  ...createExtensionAskSlice(set, get, store),
  browserFull: false,
  browserFloat: false,
  browserPop: false,
  browserFlash: 0,
  chromeExtension: null,
  browserOwnNames: {},

  hydrateChromeExtension: async () => {
    const status = await api.chromeExtensionStatus()
    set({ chromeExtension: status })
  },
  hydrateBrowserOwnNames: async (profiles, again) => {
    if (profiles === ownNamesOf && !again) return
    ownNamesOf = profiles
    set({ browserOwnNames: await api.chromeExtensionOwnNames() })
  },
  hydrateBrowser: async () => {
    const listed = bySession(await api.browserList())
    set((s) => ({ browserPages: { ...listed, ...s.browserPages } }))
  },
  toggleBrowser: () => {
    const s = get()
    const on = browserOnScreen(s)
    if (s.sideHidden && !s.browserFull) {
      s.showSide()
      if (on) return
    }
    if (on) s.closeBrowser()
    else revealBrowser(s)
  },
  closeBrowser: () => {
    const s = get()
    if (s.browserFull || s.browserFloat) set({ browserFull: false, browserFloat: false })
    else if (browserOnScreen(s)) s.toggleDockCollapsed()
  },
  focusBrowserAddress: () => {
    const s = get()
    const sessionId = s.activeId
    if (!sessionId) return
    if (inWindow(s, sessionId)) return void api.browserFocusWindow(sessionId, 'address').catch(() => {})
    if (browserOnScreen(s) && document.activeElement?.matches('.bw-url')) return s.closeBrowser()
    if (!browserOnScreen(s)) revealBrowser(s)
    s.selectAddress(sessionId)
  },
  setBrowserFull: (full) => get().placeBrowser(full ? 'full' : 'dock'),
  placeBrowser: (at) => {
    const s = get()
    const sessionId = s.activeId
    const page = sessionId ? (browserSlot()?.pageId ?? browserShownId(s, sessionId, s.browserFull)) : null
    s.rememberPlacement('browser', at === 'popover' ? 'dock' : at)
    if (at === 'dock' || at === 'popover') {
      set({ browserFull: false, browserFloat: false, browserPop: at === 'popover' })
      if (at === 'popover' && sessionId) s.showBrowserPage(sessionId, page)
      return s.revealFacet('browser')
    }
    if (s.panelFacet === 'browser' && panelOpen(s)) s.toggleDockCollapsed()
    s.showSide()
    set({ browserFull: at === 'full', browserFloat: at === 'float', browserPop: false })
  },
  openBrowserAtFront: () => {
    const s = get()
    const sessionId = s.activeId
    if (!sessionId) return
    const front = s.browserFront[sessionId]
    if (inWindow(s, sessionId)) return void (front && api.browserFocusWindow(sessionId, { pageId: front }).catch(() => {}))
    if (front) s.showBrowserPage(sessionId, front)
    if (!browserOnScreen(s)) revealBrowser(s)
    set((st) => ({ browserFlash: st.browserFlash + 1 }))
  },
  openLinkInBrowser: async (sessionId, url) => {
    const opened = await api.browserOpenPage(sessionId, url).catch(() => null)
    if (!opened || !('pageId' in opened)) return false
    const s = get()
    if (inWindow(s, sessionId)) {
      api.browserFocusWindow(sessionId, { pageId: opened.pageId }).catch(() => {})
      return true
    }
    s.showBrowserPage(sessionId, opened.pageId)
    if (!browserOnScreen(s)) revealBrowser(s)
    set((st) => ({ browserFlash: st.browserFlash + 1 }))
    return true
  },
  snapshotBrowserPage: async (pageId) => {
    const image = await api.browserSnapshot(pageId).catch(() => null)
    if (image) set({ pendingBrowserImage: { name: `browser-${pageId}.jpg`, image } })
  }
})

export const browserEvents: EventHandlers<'browser.reveal' | 'chromeExtension.status' | 'extension.asked' | 'extension.closed'> = {
  ...extensionAskEvents,
  'browser.reveal': (_set, get, e) => revealPage(get(), e),
  'chromeExtension.status': (set, _get, e) => set({ chromeExtension: e.status })
}

function revealPage(s: State, e: EventOf<'browser.reveal'>): void {
  if (s.activeId !== e.sessionId || inWindow(s, e.sessionId)) return
  if (e.user) {
    if (browserOnScreen(s)) s.showBrowserPage(e.sessionId, e.pageId)
    return
  }
  if (s.view !== 'session' || browserOnScreen(s)) return
  if (s.sideHidden) s.showSide()
  if (!s.browserPop) s.showBrowserPage(e.sessionId, e.pageId)
  if (s.placements.browser === 'dock' && !s.browserPop) revealBrowser(s)
  else s.revealFacet('browser')
}

export function inWindow(s: Pick<State, 'toolWindows'>, sessionId: string): boolean {
  return s.toolWindows.some((w) => w.tool === 'browser' && w.scope.sessionId === sessionId)
}
