// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { shell } from 'electron'
import type {
  BrowserAnnotateApi,
  BrowserFindStep,
  BrowserMenuApi,
  BrowserNavTarget,
  BrowserSizeChoice,
  BrowserWheel,
  BrowserWindowTarget,
  BrowserZoomStep,
  ChromeExtensionStatus,
  ExtensionAskPress,
  ExtensionStore,
  ProjectBrowserPick
} from '@shared/protocol'
import type { BrowserAnnotator } from '../../ports'
import type { HandlerContext, HandlersFor } from '../handler-context'
import { openPageIn } from '../../platform/open-in-app'

type BrowserCommand =
  | 'browserList'
  | 'browserWindowPages'
  | 'browserFocusWindow'
  | 'browserOpenPage'
  | 'browserClosePage'
  | 'browserNavigate'
  | 'browserShown'
  | 'browserGuestAttached'
  | 'browserCursorArrived'
  | 'browserTakeOver'
  | 'browserSetViewport'
  | 'browserZoom'
  | 'browserSnapshot'
  | 'browserSavedSites'
  | 'browserForgetSite'
  | 'browserSetKeepCookies'
  | 'browserSetAppKeepCookies'
  | 'browserSetChrome'
  | 'browserSetPick'
  | 'browserClearData'
  | 'browserFind'
  | 'browserStopFind'
  | 'browserPrint'
  | 'browserHistory'
  | 'browserForgetHistory'
  | 'browserCancelDownload'
  | 'browserShowDownload'
  | 'browserAnnotate'
  | 'browserAnnotateProbe'
  | 'browserAnnotateWheel'
  | 'browserAnnotateBoxes'
  | 'browserPageScroll'
  | 'browserWatchScroll'
  | 'chromeExtensionStatus'
  | 'chromeExtensionShowFolder'
  | 'chromeExtensionOpenStore'
  | 'chromeExtensionAnswerAsk'
  | 'chromeExtensionRename'
  | 'chromeExtensionForget'
  | 'chromeExtensionOwnNames'

export function browserHandlers(ctx: HandlerContext): HandlersFor<BrowserCommand> {
  return {
    ...menuHandlers(ctx),
    ...annotateHandlers(ctx),
    ...chromeExtensionHandlers(ctx),
    browserList: () => {
      ctx.browser.annotate.reset()
      return ctx.browser.list()
    },
    browserWindowPages: (sessionId: string) => ctx.browser.window.hydrate(sessionId),
    browserFocusWindow: (sessionId: string, to: BrowserWindowTarget) => {
      const scope = { kind: 'session', sessionId } as const
      if (!ctx.toolWindows.raise('browser', scope)) return
      const push = to === 'address' ? ({ tool: 'browser', kind: 'address' } as const) : ({ tool: 'browser', kind: 'show', pageId: to.pageId } as const)
      ctx.toolWindows.pushTo('browser', scope, push)
    },
    browserOpenPage: (sessionId: string, address?: string) => ctx.browser.openPage(sessionId, address),
    browserClosePage: (pageId: string) => ctx.browser.closePage(pageId),
    browserNavigate: (pageId: string, to: BrowserNavTarget) => ctx.browser.navigate(pageId, to),
    browserShown: (pageId: string | null, sender?: Electron.WebContents) => shownIn(ctx, pageId, sender),
    browserGuestAttached: (pageId: string, webContentsId: number) => ctx.browser.guestAttached(pageId, webContentsId),
    browserCursorArrived: (seq: number) => ctx.browser.cursorArrived(seq),
    browserTakeOver: (pageId: string) => ctx.browser.takeOver(pageId),
    browserSetViewport: (pageId: string, size: BrowserSizeChoice) => ctx.browser.setViewport(pageId, size),
    browserZoom: (pageId: string, step: BrowserZoomStep) => ctx.browser.zoom(pageId, step),
    browserSnapshot: (pageId: string) => ctx.browser.snapshot(pageId),
    browserSavedSites: (projectId: string) => ctx.manager.projectAdmin.browserSavedSites(projectId),
    browserForgetSite: (projectId: string, host: string) => ctx.manager.projectAdmin.browserForgetSite(projectId, host),
    browserSetKeepCookies: (projectId: string, on: boolean | null) => ctx.manager.projectAdmin.browserSetKeepCookies(projectId, on),
    browserSetAppKeepCookies: (on: boolean) => ctx.manager.projectAdmin.browserSetAppKeepCookies(on),
    browserSetChrome: (projectId: string, on: boolean | null) => ctx.manager.projectAdmin.browserSetChrome(projectId, on),
    browserSetPick: (projectId: string, pick: ProjectBrowserPick) => ctx.manager.projectAdmin.browserSetPick(projectId, pick),
    browserClearData: (projectId: string) => ctx.manager.projectAdmin.browserClearData(projectId)
  }
}

function menuHandlers(ctx: HandlerContext): HandlersFor<Extract<BrowserCommand, keyof BrowserMenuApi>> {
  return {
    browserFind: (pageId: string, text: string, step: BrowserFindStep) => ctx.browser.menu.find(pageId, text, step),
    browserStopFind: (pageId: string) => ctx.browser.menu.stopFind(pageId),
    browserPrint: (pageId: string) => ctx.browser.menu.print(pageId),
    browserHistory: (pageId: string) => ctx.browser.menu.history(pageId),
    browserForgetHistory: (pageId: string, url: string) => ctx.browser.menu.forgetHistory(pageId, url),
    browserCancelDownload: (id: string) => ctx.browser.menu.cancelDownload(id),
    browserShowDownload: (id: string) => ctx.browser.menu.showDownload(id)
  }
}

const NO_EXTENSION: ChromeExtensionStatus = { connected: false, known: false, folder: '', profiles: [], turnedAway: [] }

function chromeExtensionHandlers(ctx: HandlerContext): HandlersFor<Extract<BrowserCommand, `chromeExtension${string}`>> {
  return {
    chromeExtensionStatus: () => ctx.chromeExtension?.status() ?? NO_EXTENSION,
    chromeExtensionShowFolder: async () => {
      const folder = ctx.chromeExtension?.status().folder
      if (folder) await shell.openPath(folder)
    },
    chromeExtensionOpenStore: async (store: ExtensionStore) => {
      const page = ctx.chromeExtension?.storePage(store)
      if (!page) return
      const app = ctx.chromeExtension?.storeApp(store)
      if (!app || !(await openPageIn(app, page))) await shell.openExternal(page)
    },
    chromeExtensionAnswerAsk: (requestId: string, press: ExtensionAskPress) => ctx.manager.gates.extensionAsks.press(requestId, press),
    chromeExtensionRename: (profileId: string, name: string) => ctx.chromeExtension?.rename(profileId, name) ?? false,
    chromeExtensionForget: (profileId: string) => ctx.chromeExtension?.forget(profileId),
    chromeExtensionOwnNames: async () => (await ctx.chromeExtension?.ownNames()) ?? {}
  }
}

function annotateHandlers(ctx: HandlerContext): HandlersFor<Extract<BrowserCommand, keyof BrowserAnnotateApi>> {
  const annotate = (): BrowserAnnotator => ctx.browser.annotate
  return {
    browserAnnotate: (pageId: string, on: boolean) => {
      if (on) return annotate().start(pageId)
      annotate().stop(pageId)
      return null
    },
    browserAnnotateProbe: (pageId: string, x: number, y: number, detail?: boolean) => annotate().probe(pageId, x, y, detail === true),
    browserAnnotateWheel: (pageId: string, wheel: BrowserWheel) => annotate().wheel(pageId, wheel),
    browserAnnotateBoxes: (pageId: string, nodes: number[]) => annotate().boxes(pageId, nodes),
    browserPageScroll: (pageId: string) => annotate().scroll(pageId),
    browserWatchScroll: (pageId: string, on: boolean) => annotate().watchScroll(pageId, on)
  }
}

const watched = new WeakSet<Electron.WebContents>()

function shownIn(ctx: HandlerContext, pageId: string | null, sender?: Electron.WebContents): void {
  if (!sender) return ctx.browser.setShown(pageId)
  if (!watched.has(sender)) {
    watched.add(sender)
    sender.once('destroyed', () => ctx.browser.setShown(null, sender.id))
  }
  ctx.browser.setShown(pageId, sender.id)
}
