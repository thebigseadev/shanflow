// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Event, WebContents, WebPreferences } from 'electron'
import { admitDemo, containDemo, isDemoGuest } from '../../file-viewer/demo-guest'
import { logger } from '../../platform/logger'
import type { GuestPage } from '../guest-driver'
import { insideRoot } from '../local-page'
import { admitWebview, guestMatches } from './attach'

export interface Admission {
  page: GuestPage
  partition: string
}

export interface GuestHostsDeps {
  facts(pageId: string): GuestPage | undefined
  bound(pageId: string): boolean
  keepsCookies(projectPath: string): boolean
  session(partition: string): unknown
  wire(guest: WebContents): void
}

const log = logger('browser')

export class GuestHosts {
  public readonly admitted = new Map<string, Admission>()
  private main: WebContents | null = null
  private window: { host: WebContents; sessionId: string } | null = null
  private readonly heard = new WeakSet<WebContents>()

  public constructor(private readonly deps: GuestHostsDeps) {}

  public embedMain(host: WebContents): void {
    this.main = host
    this.hear(host)
  }

  public mainUp(): boolean {
    return !!this.main && !this.main.isDestroyed()
  }

  public bindWindow(host: WebContents, sessionId: string): string[] {
    const was = this.window?.sessionId
    this.window = { host, sessionId }
    this.hear(host)
    return was === undefined || was === sessionId ? [sessionId] : [was, sessionId]
  }

  public unbindWindow(): string[] {
    const was = this.window?.sessionId
    this.window = null
    return was === undefined ? [] : [was]
  }

  public hostOf(pageId: string): WebContents | null {
    const sessionId = this.deps.facts(pageId)?.sessionId
    const window = this.window?.host.isDestroyed() === false ? this.window : null
    return window && sessionId === window.sessionId ? window.host : this.main
  }

  public ours(pageId: string, guest: WebContents): boolean {
    const admission = this.admitted.get(pageId)
    if (!admission) return false
    const facts = { type: guest.getType(), host: guest.hostWebContents, session: guest.session }
    return guestMatches(facts, { host: this.hostOf(pageId), session: this.deps.session(admission.partition) })
  }

  public forget(pageId: string): void {
    this.admitted.delete(pageId)
  }

  public hear(host: WebContents): void {
    if (this.heard.has(host)) return
    this.heard.add(host)
    host.on('will-attach-webview', (e, prefs, params) => {
      if (host !== this.main || !admitDemo(prefs, params)) this.willAttach(host, e, prefs, params)
    })
    host.on('did-attach-webview', (_e, guest) => (isDemoGuest(guest) ? containDemo(guest) : this.deps.wire(guest)))
  }

  private willAttach(host: WebContents, e: Event, prefs: WebPreferences, params: Record<string, string>): void {
    const verdict = admitWebview(prefs, params, {
      admissible: (pageId) => (this.deps.bound(pageId) || this.hostOf(pageId) !== host ? undefined : this.deps.facts(pageId)),
      within: insideRoot,
      keepsCookies: (projectPath) => this.deps.keepsCookies(projectPath),
      harden: (partition) => void this.deps.session(partition)
    })
    if (!verdict.ok) {
      log.warn(`vetoed a webview: ${verdict.reason}`)
      e.preventDefault()
      return
    }
    this.admitted.set(verdict.pageId, { page: verdict.page, partition: verdict.partition })
  }
}
