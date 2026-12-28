// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { webContents, type WebContents } from 'electron'
import type { BrowserZoomStep } from '@shared/protocol'
import { logger } from '../../platform/logger'
import type { KeepCookies } from '../../ports'
import type {
  DownloadSink,
  GuestDriver,
  GuestHandle,
  GuestInput,
  GuestOwner,
  GuestStep,
  GuestUnload,
  SpaceSink
} from '../guest-driver'
import type { GuestEvent } from '../guest-events'
import type { KeyRoute } from '../guest-keys'
import { insideRoot, webPage } from '../local-page'
import { NetworkLog } from '../net/network-log'
import { nextZoom } from '../page-zoom'
import { guestUrl, shownUrl } from '../project-url'
import type { BrowserEmbedder } from './browser-embedder'
import { ElectronDownloads } from './downloads'
import { ElectronGuestHandle } from './guest-handle'
import { GuestHosts, type Admission } from './guest-hosts'
import { wireGuest, type GuestSink } from './guest-wiring'
import { projectSession, type PartitionHooks } from './partition-session'
import { watchScrollInput } from './scroll-watch'

const USER_GESTURE_MS = 1000

const STEPS: Readonly<Record<GuestStep, (guest: WebContents) => void>> = {
  back: (g) => g.navigationHistory.goBack(), forward: (g) => g.navigationHistory.goForward(), stop: (g) => g.stop(),
  reload: (g) => g.reload(), hardReload: (g) => g.reloadIgnoringCache()
}

export class ElectronGuestHost implements GuestDriver, BrowserEmbedder {
  private owner: GuestOwner | null = null
  private space: SpaceSink | null = null
  private readonly guests = new Map<string, WebContents>()
  private readonly handles = new Map<string, ElectronGuestHandle>()
  private readonly waiters = new Map<string, Set<(handle: GuestHandle | undefined) => void>>()
  private readonly pageByGuest = new Map<number, string>()
  private readonly pending = new Map<string, string>()
  private readonly lastInput = new Map<number, number>()
  private readonly traffic = new NetworkLog()
  private readonly downloads = new ElectronDownloads((guest) => this.pageOf(guest))
  private readonly hooks: PartitionHooks = {
    completed: (details) => this.traffic.completed(details),
    failed: (details) => this.traffic.failed(details),
    download: (e, item, wc) => this.downloads.start(e, item, wc)
  }
  private readonly sink: GuestSink = {
    allows: (guest, url) => this.allows(guest, url),
    event: (guest, ev) => this.event(guest, ev),
    refused: (guest, url) => this.withPage(guest, (id) => this.owner?.guestEvent(id, { kind: 'refused', url })),
    popup: (guest, url) => this.popup(guest, url),
    unload: (guest) => this.unload(guest),
    synthetic: (guest, input) => this.synthetic(guest, input),
    userInput: (guest) => this.userInput(guest),
    command: (guest, route) => this.command(guest, route),
    gone: (guest) => this.gone(guest),
    annotating: (guest) => this.space?.annotating(this.pageByGuest.get(guest.id) ?? '') === true,
    spaceUp: (guest) => this.withPage(guest, (id) => this.space?.spaceUp(id))
  }
  private readonly hosts = new GuestHosts({
    facts: (pageId) => this.owner?.pageFacts(pageId),
    bound: (pageId) => this.guests.has(pageId),
    keepsCookies: (projectPath) => this.keep.keeps(projectPath),
    session: (partition) => projectSession(partition, this.hooks),
    wire: (guest) => wireGuest(guest, this.sink)
  })

  public constructor(private readonly keep: Pick<KeepCookies, 'keeps'>) {}

  public serve(owner: GuestOwner): void {
    this.owner = owner
  }

  public embedIn(embedder: WebContents): void {
    this.hosts.embedMain(embedder)
  }

  public guardWindow(host: WebContents): void {
    this.hosts.hear(host)
  }

  public hostWindow(host: WebContents, sessionId: string): void {
    for (const moved of this.hosts.bindWindow(host, sessionId)) this.unhost(moved)
  }

  public closeWindow(): void {
    for (const moved of this.hosts.unbindWindow()) this.unhost(moved)
  }

  public available(): boolean {
    return this.hosts.mainUp()
  }

  public load(pageId: string, url: string): void {
    const guest = this.guests.get(pageId)
    if (guest) guest.loadURL(guestUrl(this.owner?.pageFacts(pageId), url)).catch(() => {})
    else this.pending.set(pageId, url)
  }

  public go(pageId: string, step: GuestStep): void {
    const guest = this.guests.get(pageId)
    if (guest) STEPS[step](guest)
  }

  public zoom(pageId: string, step: BrowserZoomStep): void {
    const guest = this.guests.get(pageId)
    if (!guest) return
    guest.setZoomFactor(nextZoom(guest.getZoomFactor(), step))
    for (const [id, g] of this.guests) this.owner?.guestEvent(id, { kind: 'zoom', zoom: g.getZoomFactor() })
  }

  public release(pageId: string): void {
    const guest = this.guests.get(pageId)
    if (guest) {
      this.pageByGuest.delete(guest.id)
      this.lastInput.delete(guest.id)
    }
    this.guests.delete(pageId)
    this.handles.delete(pageId)
    this.hosts.forget(pageId)
    this.pending.delete(pageId)
    for (const done of this.waiters.get(pageId) ?? []) done(undefined)
    this.waiters.delete(pageId)
  }

  public serveDownloads(sink: DownloadSink): void {
    this.downloads.serve(sink)
  }

  public cancelDownload(id: string): void {
    this.downloads.cancel(id)
  }

  public showDownload(id: string): void {
    this.downloads.show(id)
  }

  public watchSpace(sink: SpaceSink): void {
    this.space = sink
  }

  public watchScroll(pageId: string, onInput: () => void): () => void {
    const guest = this.guests.get(pageId)
    return guest ? watchScrollInput(guest, onInput) : () => {}
  }

  public attached(pageId: string, timeoutMs: number): Promise<GuestHandle | undefined> {
    const handle = this.handles.get(pageId)
    if (handle || !this.available()) return Promise.resolve(handle)
    return new Promise((resolve) => {
      const waiters = this.waiters.get(pageId) ?? new Set()
      const done = (h: GuestHandle | undefined): void => {
        clearTimeout(timer)
        waiters.delete(done)
        resolve(h)
      }
      const timer = setTimeout(() => done(undefined), timeoutMs)
      waiters.add(done)
      this.waiters.set(pageId, waiters)
    })
  }

  public bind(pageId: string, webContentsId: number): void {
    const guest = webContents.fromId(webContentsId)
    if (!guest || this.guests.has(pageId) || !this.hosts.ours(pageId, guest)) {
      logger('browser').warn(`refused to bind guest ${webContentsId} to page ${pageId}`)
      return
    }
    this.guests.set(pageId, guest)
    this.pageByGuest.set(guest.id, pageId)
    const handle = new ElectronGuestHandle(guest, this.traffic, (url) => guestUrl(this.owner?.pageFacts(pageId), url))
    this.handles.set(pageId, handle)
    for (const done of this.waiters.get(pageId) ?? []) done(handle)
    this.waiters.delete(pageId)
    const history = guest.navigationHistory
    this.owner?.guestEvent(pageId, {
      kind: 'synced',
      url: shownUrl(guest.getURL()),
      title: guest.getTitle(),
      loading: guest.isLoading(),
      back: history.canGoBack(),
      fwd: history.canGoForward()
    })
    this.owner?.guestEvent(pageId, { kind: 'zoom', zoom: guest.getZoomFactor() })
    const pending = this.pending.get(pageId)
    this.pending.delete(pageId)
    if (pending && pending !== shownUrl(guest.getURL())) this.load(pageId, pending)
  }

  private allows(guest: WebContents, url: string): boolean {
    const pageId = this.pageByGuest.get(guest.id)
    if (pageId !== undefined) return this.owner?.navigationAllowed(pageId, url) ?? false
    return this.waiting(guest).some(([, a]) => webPage(url, a.page.root, insideRoot).ok)
  }

  private waiting(guest: WebContents): Array<[string, Admission]> {
    return [...this.hosts.admitted].filter(([id, a]) => !this.guests.has(id) && projectSession(a.partition, this.hooks) === guest.session)
  }

  private popup(guest: WebContents, url: string): void {
    const pageId = this.pageByGuest.get(guest.id)
    const admission = pageId === undefined ? undefined : this.hosts.admitted.get(pageId)
    if (pageId === undefined || !admission) return
    const byUser = Date.now() - (this.lastInput.get(guest.id) ?? 0) <= USER_GESTURE_MS
    if (byUser && webPage(url, admission.page.root, insideRoot).ok) this.owner?.openFromPage(admission.page.sessionId, url)
    else this.owner?.guestEvent(pageId, { kind: 'popup', url })
  }

  private unload(guest: WebContents): GuestUnload {
    const pageId = this.pageByGuest.get(guest.id)
    return pageId === undefined ? 'leave' : (this.owner?.unload(pageId) ?? 'leave')
  }

  private command(guest: WebContents, route: Exclude<KeyRoute, 'page'>): void {
    if (route === 'drop') return
    if (typeof route === 'object' && 'command' in route) return this.withPage(guest, (id) => this.owner?.menuCommand(id, route.command))
    if (typeof route === 'object') return this.withPage(guest, (id) => this.owner?.zoom(id, route.zoom))
    this.withPage(guest, (id) => this.owner?.navigate(id, route))
  }

  private synthetic(guest: WebContents, input: GuestInput): boolean {
    const pageId = this.pageByGuest.get(guest.id)
    return pageId !== undefined && this.handles.get(pageId)?.isSynthetic(input) === true
  }

  private userInput(guest: WebContents): void {
    this.lastInput.set(guest.id, Date.now())
    this.withPage(guest, (id) => this.owner?.userInput(id))
  }

  private event(guest: WebContents, ev: GuestEvent): void {
    const fresh = ev.kind === 'navigated' && ev.inPage !== true
    if (fresh) this.traffic.committed(guest.id, ev.url)
    this.withPage(guest, (id) => {
      if (fresh) this.downloads.navigated(id)
      this.owner?.guestEvent(id, ev)
    })
  }

  private pageOf(guest: WebContents): { pageId: string; sessionId: string } | undefined {
    const waiting = this.waiting(guest)
    const pageId = this.pageByGuest.get(guest.id) ?? (waiting.length === 1 ? waiting[0]![0] : undefined)
    const facts = pageId === undefined ? undefined : this.owner?.pageFacts(pageId)
    return pageId === undefined || !facts ? undefined : { pageId, sessionId: facts.sessionId }
  }

  private gone(guest: WebContents): void {
    this.lastInput.delete(guest.id)
    this.traffic.forget(guest.id)
    const pageId = this.pageByGuest.get(guest.id)
    if (pageId === undefined) return
    this.unbind(pageId)
    this.owner?.guestEvent(pageId, { kind: 'gone' })
  }

  private unhost(sessionId: string): void {
    for (const [pageId, admission] of this.hosts.admitted) {
      if (admission.page.sessionId !== sessionId) continue
      this.hosts.forget(pageId)
      if (this.unbind(pageId)) this.owner?.guestEvent(pageId, { kind: 'gone' })
    }
  }

  private unbind(pageId: string): boolean {
    const guest = this.guests.get(pageId)
    if (guest) this.pageByGuest.delete(guest.id)
    this.handles.delete(pageId)
    return this.guests.delete(pageId)
  }

  private withPage(guest: WebContents, fn: (pageId: string) => void): void {
    const pageId = this.pageByGuest.get(guest.id)
    if (pageId !== undefined) fn(pageId)
  }
}
