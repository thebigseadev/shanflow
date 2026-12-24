// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BrowserAnnotateEvent } from './browser-annotate'
import type { BrowserMenuEvent } from './browser-menu'
import type { BaseEvent } from './domain'
import type { BrowserWindowRead, BrowserWindowTarget } from './browser-window'
import type { MenuCommandEvent } from './menu-command'

export const BROWSER_PAGE_LIMIT = 8
export const BROWSER_PAGE_TAG = 'browser-page:'

export type BrowserPageShows =
  | { kind: 'page' }
  | { kind: 'new' }
  | { kind: 'refused'; url: string }
  | { kind: 'unreachable'; url: string }
  | { kind: 'untrusted'; url: string }

export type BrowserControl = 'none' | 'agent' | 'user'

export type BrowserViewportPreset = 'mobile' | 'tablet' | 'desktop'

export const BROWSER_VIEWPORTS: Readonly<Record<BrowserViewportPreset, { width: number; height: number }>> = {
  mobile: { width: 390, height: 844 },
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1280, height: 800 }
}

export interface BrowserViewport {
  width: number
  height?: number
  preset?: BrowserViewportPreset
}

export const BROWSER_SIZE_RANGE = { min: 200, max: 3840 } as const

export type BrowserSizeChoice = BrowserViewportPreset | BrowserViewport | null

export interface BrowserPage {
  id: string
  sessionId: string
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  shows: BrowserPageShows
  control: BrowserControl
  viewport: BrowserViewport | null
  jar: number
  zoom: number
}

export type BrowserZoomStep = 'in' | 'out' | 'reset'

export type BrowserNavTarget = { url: string } | 'back' | 'forward' | 'reload' | 'hardReload' | 'stop'

export type BrowserOpenResult = { pageId: string } | { refused: 'limit' | 'no-session' }

export interface BrowserImage {
  jpeg: string
  width: number
  height: number
}

export interface BrowserSavedSite {
  host: string
  savedAt: number
  savedFrom?: string
}

export interface BrowserSessionPages {
  pages: BrowserPage[]
  front: string | null
}

export interface BrowserChord {
  code: string
  key: string
  shift: boolean
  alt: boolean
}

export interface BrowserApi {
  browserList(): Promise<BrowserPage[]>
  browserFocusWindow(sessionId: string, to: BrowserWindowTarget): Promise<void>
  browserWindowPages(sessionId: string): Promise<BrowserWindowRead | null>
  browserOpenPage(sessionId: string, address?: string): Promise<BrowserOpenResult>
  browserClosePage(pageId: string): Promise<void>
  browserNavigate(pageId: string, to: BrowserNavTarget): Promise<void>
  browserShown(pageId: string | null): Promise<void>
  browserGuestAttached(pageId: string, webContentsId: number): Promise<void>
  browserCursorArrived(seq: number): Promise<void>
  browserTakeOver(pageId: string): Promise<void>
  browserSetViewport(pageId: string, size: BrowserSizeChoice): Promise<void>
  browserZoom(pageId: string, step: BrowserZoomStep): Promise<void>
  browserSnapshot(pageId: string): Promise<BrowserImage | null>
  browserSavedSites(projectId: string): Promise<BrowserSavedSite[]>
  browserForgetSite(projectId: string, host: string): Promise<BrowserSavedSite[]>
  browserSetKeepCookies(projectId: string, on: boolean | null): Promise<void>
  browserSetAppKeepCookies(on: boolean): Promise<void>
  browserSetChrome(projectId: string, on: boolean | null): Promise<void>
  browserSetPick(projectId: string, pick: ProjectBrowserPick): Promise<void>
  browserClearData(projectId: string): Promise<void>
}

export interface ChromeExtensionApi {
  chromeExtensionStatus(): Promise<ChromeExtensionStatus>
  chromeExtensionShowFolder(): Promise<void>
  chromeExtensionOpenStore(store: ExtensionStore): Promise<void>
  chromeExtensionAnswerAsk(requestId: string, answer: ExtensionAskPress): Promise<void>
  chromeExtensionRename(profileId: string, name: string): Promise<boolean>
  chromeExtensionForget(profileId: string): Promise<void>
  chromeExtensionOwnNames(): Promise<Record<string, string>>
}

export type ExtensionStore = 'chrome' | 'edge'

export type ExtensionAskPress = ExtensionStore | 'in-app' | { profile: string }

export type ExtensionAskOutcome = 'connected' | 'in-app' | 'dismissed' | { profile: string }

export type ExtensionAskAbout = 'pick' | { missing: string }

export type ExtensionAskEvent =
  | (BaseEvent & { type: 'extension.asked'; requestId: string; about?: ExtensionAskAbout })
  | (BaseEvent & { type: 'extension.closed'; requestId: string; outcome: ExtensionAskOutcome })

export const EXTENSION_BROWSERS = ['Chrome', 'Edge', 'Brave'] as const
export type ExtensionBrowser = (typeof EXTENSION_BROWSERS)[number]

export interface ProfileMark {
  profile: string
  call: string
  at: number
  browser?: ExtensionBrowser
}

export type ClaudeBrowser = 'shanflow' | 'claude-in-chrome'

export interface ProjectBrowserPick {
  browserProfiles?: string[] | undefined
  claudeBrowser?: ClaudeBrowser | undefined
}

export interface BrowserProfile {
  id: string
  label: string
  name?: string
  browser?: ExtensionBrowser
  needsUpdate?: true
  outdated?: true
  pickedAt?: number
  connected: boolean
}

export interface ChromeExtensionStatus {
  connected: boolean
  known: boolean
  browser?: ExtensionBrowser | undefined
  folder: string
  stores?: ExtensionStore[] | undefined
  installed?: ExtensionStore[] | undefined
  profiles: BrowserProfile[]
  turnedAway: (ExtensionBrowser | null)[]
}

export type BrowserEvent =
  | (BaseEvent & { type: 'browser.pages'; pages: BrowserPage[]; front: string | null })
  | (BaseEvent & { type: 'browser.cursor'; pageId: string; x: number; y: number; seq: number; press?: true })
  | (BaseEvent & { type: 'browser.reveal'; pageId: string; user?: true })
  | MenuCommandEvent
  | BrowserMenuEvent
  | BrowserAnnotateEvent
