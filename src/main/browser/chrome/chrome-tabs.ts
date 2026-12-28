// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionMode } from '@shared/protocol'
import type { ChromeTabEvent, ProfileLink, SiteAnswer, SiteAsk } from '../../ports'
import { abortReason, raceSignal, withTimeout } from '../abort'
import { browserError, browserNote, clip } from '../errors'
import type { Cdp } from '../cdp/lease'
import { AttachedTabs } from './attached-tabs'
import { letGo, showPointer, TabPointers, userTookOver, type TabPointer } from './chrome-pointer'
import { PageMemory, type PageMemo } from '../cdp/page-memory'
import { ChromeNetwork } from './chrome-network'
import { chromeError } from './errors'
import { PageOwner } from './page-owner'
import { whileUsable } from './same-site'
import { hostOf, SiteGrants, webHost } from './site-grants'

export interface ChromeTab {
  id: number
  title: string
  url: string
  active: boolean
}

export interface ChromeTabsDeps {
  link: ProfileLink
  askSite(sessionId: string, ask: SiteAsk, signal: AbortSignal): Promise<SiteAnswer>
  titleOf(sessionId: string): string
  modeOf(sessionId: string): PermissionMode | undefined
}

export interface TabOp {
  sessionId: string
  tab: ChromeTab
  cdp: Cdp
  memo: PageMemo
  signal: AbortSignal
  pointer: TabPointer
  on(cb: (method: string, params: unknown) => void): () => void
}

interface Started {
  errorText?: string
  loaderId?: string
}

const LOAD_MS = 15_000
const MAX_CHECKS = 3
const GROUP_TITLE_CHARS = 24
const ENABLES = ['Page.enable', 'DOM.enable', 'Accessibility.enable', 'Network.enable']

export class ChromeTabs {
  private readonly memory = new PageMemory()
  private readonly attached = new AttachedTabs()
  private readonly loads = new Map<number, () => void>()
  private readonly pointers = new TabPointers()
  private readonly owner = new PageOwner()
  public readonly grants: SiteGrants
  public readonly network = new ChromeNetwork()

  public constructor(private readonly deps: ChromeTabsDeps) {
    this.grants = new SiteGrants(deps.modeOf)
    deps.link.onTabEvent((event) => this.tabEvent(event))
    deps.link.onDropped(() => this.dropAll())
  }

  public shown(sessionId: string, tab: ChromeTab): { title: string; url: string } {
    const host = hostOf(tab.url)
    const visible = tab.url === 'about:blank' || (host !== undefined && this.grants.allows(sessionId, host, this.owner.owns(tab.id)))
    return visible ? { title: tab.title || 'Untitled', url: tab.url } : { title: 'not opened yet', url: host ? new URL(tab.url).origin : tab.url }
  }

  public usable(sessionId: string, tab: ChromeTab, url: string): boolean {
    const host = hostOf(url)
    return host !== undefined && (host === hostOf(tab.url) || this.grants.allows(sessionId, host))
  }

  public peek(sessionId: string, tabId: number, signal: AbortSignal): Promise<ChromeTab | null> {
    return this.deps.link.request<ChromeTab | null>('tabs.get', { group: this.group(sessionId), tabId }, signal)
  }

  public takeNotes(tabId: number): string[] {
    return this.memory.takeNotes(String(tabId))
  }

  public list(sessionId: string, signal: AbortSignal): Promise<ChromeTab[]> {
    return this.deps.link.request<ChromeTab[]>('tabs.list', { group: this.group(sessionId) }, signal)
  }

  public async create(sessionId: string, url: string | undefined, tool: string, signal: AbortSignal): Promise<ChromeTab> {
    if (url !== undefined) await this.access(sessionId, url, { tool, signal, own: true })
    const blank = await this.deps.link.request<ChromeTab>('tabs.create', { group: this.group(sessionId), url: 'about:blank' }, signal)
    this.owner.madeTab(blank.id)
    if (url === undefined) return blank
    const op = await this.held(sessionId, blank.id, blank, signal)
    await this.loaded(op, () => op.cdp.send<Started>('Page.navigate', { url }), url)
    return (await this.peek(sessionId, blank.id, signal)) ?? blank
  }

  public async close(sessionId: string, tabId: number, signal: AbortSignal): Promise<void> {
    await this.deps.link.request('tabs.close', { group: this.group(sessionId), tabId }, signal)
    this.attached.forget(tabId)
    this.owner.closed(tabId)
    this.forgetPage(tabId)
    this.memory.forget(String(tabId))
  }

  public async op(sessionId: string, tabId: number, tool: string, signal: AbortSignal): Promise<TabOp> {
    const tab = await this.settled(sessionId, await this.peek(sessionId, tabId, signal), tool, signal)
    const op = await this.held(sessionId, tabId, tab, signal)
    const now = await this.peek(sessionId, tabId, signal)
    if (now && hostOf(now.url) !== hostOf(op.tab.url)) op.tab = (await this.settled(sessionId, now, tool, signal)) ?? now
    return { ...op, cdp: whileUsable(op.cdp, () => this.checkSite(op)) }
  }

  public async leaving(sessionId: string, tabId: number, signal: AbortSignal): Promise<TabOp> {
    return this.held(sessionId, tabId, await this.peek(sessionId, tabId, signal), signal)
  }

  public async navigate(op: TabOp, to: string, tool: string): Promise<void> {
    const ours = this.owner.ours(op.tab.id)
    if (to !== 'back' && to !== 'forward') {
      await this.access(op.sessionId, to, { tool, signal: op.signal, own: ours })
      return await this.loaded(op, () => op.cdp.send<Started>('Page.navigate', { url: to }), to)
    }
    const history = await op.cdp.send<{ currentIndex: number; entries: Array<{ id: number; url: string }> }>('Page.getNavigationHistory')
    const entry = history.entries[history.currentIndex + (to === 'back' ? -1 : 1)]
    if (!entry) throw browserError.badInput(`There is no page to go ${to} to.`)
    await this.access(op.sessionId, entry.url, { tool, signal: op.signal, own: ours })
    const step = async (): Promise<Started> => {
      await op.cdp.send('Page.navigateToHistoryEntry', { entryId: entry.id })
      return { loaderId: 'history' }
    }
    await this.loaded(op, step, entry.url)
  }

  public release(sessionId: string): void {
    for (const [tabId, setup] of this.attached.take(sessionId)) {
      void setup.then(() => letGo(this.cdpOf(sessionId, tabId)).finally(() => this.detachUnlessRetaken(tabId))).catch(() => {})
      this.forgetPage(tabId)
    }
    this.grants.endTurn(sessionId)
  }

  public stopped(sessionId: string): void {
    this.release(sessionId)
    this.grants.clear(sessionId)
  }

  private group(sessionId: string): { key: string; title: string } {
    return { key: sessionId, title: `ShanFlow · ${clip(this.deps.titleOf(sessionId), GROUP_TITLE_CHARS)}` }
  }

  private cdpOf(sessionId: string, tabId: number, signal?: AbortSignal): Cdp {
    const group = this.group(sessionId)
    return { send: <T>(method: string, params?: object) => this.deps.link.request<T>('cdp.send', { group, tabId, method, params: params ?? {} }, signal) }
  }

  private async held(sessionId: string, tabId: number, tab: ChromeTab | null, signal: AbortSignal): Promise<TabOp> {
    if (!tab) throw chromeError.notTheirs(String(tabId))
    const cdp = this.cdpOf(sessionId, tabId, signal)
    await this.attach(sessionId, tabId, signal)
    const pointer = this.pointers.of(tabId)
    pointer.taken = false
    await showPointer(cdp, pointer)
    const on = (cb: (method: string, params: unknown) => void): (() => void) =>
      this.deps.link.onTabEvent((e) => {
        if (e.kind === 'cdp' && e.tabId === tabId) cb(e.method, e.params)
      })
    return { sessionId, tab, cdp, memo: this.memory.of(String(tabId)), signal, pointer, on }
  }

  private checkSite({ sessionId, tab }: TabOp): void {
    const url = this.owner.address(tab.id) ?? tab.url
    const host = hostOf(url)
    if (url === 'about:blank' || host === hostOf(tab.url)) return
    if (host === undefined || !this.grants.follows(sessionId, host, this.owner.owns(tab.id))) throw chromeError.movedAway(tab.id, url)
  }

  private async settled(sessionId: string, first: ChromeTab | null, tool: string, signal: AbortSignal): Promise<ChromeTab | null> {
    let tab = first
    for (let tries = 0; tries < MAX_CHECKS; tries++) {
      if (!tab || tab.url === 'about:blank' || (await this.access(sessionId, tab.url, { tool, signal, own: this.owner.owns(tab.id) }))) return tab
      const now: ChromeTab | null = await this.peek(sessionId, tab.id, signal)
      if (!now || hostOf(now.url) === hostOf(tab.url)) return now
      tab = now
    }
    throw browserError.badInput(`Tab ${first?.id ?? ''} kept moving to other sites while the user was asked; try again.`)
  }

  private async access(sessionId: string, url: string, { tool, signal, own }: { tool: string; signal: AbortSignal; own: boolean }): Promise<boolean> {
    const host = webHost(url)
    if (this.grants.covers(sessionId, host, own)) return true
    this.grants.answered(sessionId, host, await this.deps.askSite(sessionId, { tool, host, url }, signal))
    return false
  }

  private forgetPage(tabId: number): void {
    this.memory.navigated(String(tabId), false)
    this.memory.detached(String(tabId))
    this.network.forget(tabId)
    this.pointers.forget(tabId)
    this.owner.forget(tabId)
  }

  private dropAll(): void {
    for (const tabId of this.attached.takeAll()) this.forgetPage(tabId)
  }

  private answerDialog(tabId: number, params: unknown): void {
    const { type = 'alert', message = '' } = (params ?? {}) as { type?: string; message?: string }
    const sessionId = this.attached.sessionOf(tabId)
    if (sessionId === undefined) return
    const accept = type === 'alert'
    this.deps.link.request('cdp.send', { group: this.group(sessionId), tabId, method: 'Page.handleJavaScriptDialog', params: { accept } }).catch(() => {})
    if (!accept) this.memory.note(String(tabId), browserNote.dialog(`tab ${tabId}`, type, message))
  }

  private attach(sessionId: string, tabId: number, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return Promise.reject(abortReason(signal))
    return raceSignal(this.attached.ready(sessionId, tabId, () => this.setUp(sessionId, tabId)), signal)
  }

  private async setUp(sessionId: string, tabId: number): Promise<void> {
    await this.deps.link.request('cdp.attach', { group: this.group(sessionId), tabId })
    try {
      for (const method of ENABLES) await this.cdpOf(sessionId, tabId).send(method)
    } catch (e) {
      await this.deps.link.request('cdp.detach', { tabId }).catch(() => {})
      throw e
    }
  }

  private async detachUnlessRetaken(tabId: number): Promise<void> {
    if (this.attached.sessionOf(tabId) === undefined) await this.deps.link.request('cdp.detach', { tabId }).catch(() => {})
  }

  private async topLayerChanged(tabId: number): Promise<void> {
    const sessionId = this.attached.sessionOf(tabId)
    if (sessionId !== undefined && (await userTookOver(this.cdpOf(sessionId, tabId)))) this.pointers.of(tabId).taken = true
  }

  private pageLoaded(tabId: number): void {
    const sessionId = this.attached.sessionOf(tabId)
    const pointer = this.pointers.of(tabId)
    if (sessionId !== undefined && !pointer.taken) void showPointer(this.cdpOf(sessionId, tabId), pointer)
  }

  private async loaded(op: TabOp, start: () => Promise<Started>, url: string): Promise<void> {
    const load = new Promise<void>((resolve) => this.loads.set(op.tab.id, resolve))
    this.owner.loadStarts(op.tab.id)
    try {
      const started = await start()
      if (started.errorText) throw browserError.unreachable(url, started.errorText)
      if (started.loaderId !== undefined) await raceSignal(withTimeout(load, LOAD_MS, () => undefined), op.signal)
    } finally {
      this.loads.delete(op.tab.id)
      this.owner.loadEnds(op.tab.id)
    }
  }

  private tabEvent(event: ChromeTabEvent): void {
    const page = String(event.tabId)
    if (event.kind === 'detached') {
      this.attached.forget(event.tabId)
      this.forgetPage(event.tabId)
      return
    }
    if (event.method === 'Page.javascriptDialogOpening') return this.answerDialog(event.tabId, event.params)
    this.network.event(event.tabId, event.method, event.params)
    if (event.method === 'Page.domContentEventFired') return this.pageLoaded(event.tabId)
    if (event.method === 'DOM.topLayerElementsUpdated') return void this.topLayerChanged(event.tabId)
    if (this.owner.event(event.tabId, event.method, event.params)) this.memory.navigated(page, false)
    else if (event.method === 'Page.navigatedWithinDocument') this.memory.navigated(page, true)
    else if (event.method === 'Page.loadEventFired') this.loads.get(event.tabId)?.()
  }
}
