// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BrowserPage } from '@shared/protocol'
import type { AgentPage, BrowserToolContext } from '../../ports'
import { raceSignal } from '../abort'
import { agentPage } from '../agent-page'
import { browserError, type BrowserToolError } from '../errors'
import { outsideHost, parseUrl, type WebVerdict } from '../local-page'
import type { SiteAccess } from '../site-access'

export interface SiteGateDeps {
  access: SiteAccess
  verdict(sessionId: string, url: string): WebVerdict | undefined
}

interface Site {
  host: string
  url: string
}

export class SiteGate {
  public constructor(private readonly deps: SiteGateDeps) {}

  public async admitLoad(ctx: BrowserToolContext, url: string, signal: AbortSignal): Promise<string> {
    const { access } = this.deps
    access.setOpensSites(ctx.sessionId, ctx.opensSites, ctx.bypass)
    const verdict = this.deps.verdict(ctx.sessionId, url)
    if (!verdict?.ok) throw browserError.unsupportedAddress(url)
    const { host } = verdict
    if (host !== null) access.spendOnce(ctx.sessionId, host)
    if (host !== null && !access.follows(ctx.sessionId, host)) await this.ask(ctx, { host, url: verdict.url }, signal)
    return verdict.url
  }

  public async admitCurrent(ctx: BrowserToolContext, url: string, own: boolean, signal: AbortSignal): Promise<void> {
    this.deps.access.setOpensSites(ctx.sessionId, ctx.opensSites, ctx.bypass)
    const host = outsideHost(url)
    if (host !== null && !this.deps.access.allows(ctx.sessionId, host, own)) await this.ask(ctx, { host, url }, signal)
  }

  public stray(sessionId: string, url: string, own: boolean): BrowserToolError | undefined {
    return this.usable(sessionId, url, own) ? undefined : browserError.needsAccess(parseUrl(url)?.origin ?? url)
  }

  public usable(sessionId: string, url: string, own: boolean): boolean {
    const host = outsideHost(url)
    return host === null || this.deps.access.allows(sessionId, host, own)
  }

  public view(page: BrowserPage, own: boolean, bypass: boolean): AgentPage {
    const { access } = this.deps
    const host = outsideHost(page.url)
    const seen = agentPage(page)
    if (host === null || access.granted(page.sessionId, host, own)) return seen
    return bypass && access.unasked(page.sessionId, host) ? seen : { ...seen, outside: host }
  }

  private async ask(ctx: BrowserToolContext, site: Site, signal: AbortSignal): Promise<void> {
    const { access } = this.deps
    const { sessionId } = ctx
    if (access.deniedThisTurn(sessionId, site.host)) throw browserError.userDeclined(site.host)
    const answer = await raceSignal(ctx.askSite(site, signal), signal)
    if (answer === 'deny') {
      access.denyForTurn(sessionId, site.host)
      throw browserError.userDeclined(site.host)
    }
    access.grant(sessionId, site.host, answer)
  }
}
