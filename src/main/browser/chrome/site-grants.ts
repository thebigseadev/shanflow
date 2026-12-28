// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionMode } from '@shared/protocol'
import type { SiteAnswer } from '../../ports'
import { browserError } from '../errors'
import { isMoneySite } from '../money-sites'
import { opensSites } from '../site-access'
import { chromeError } from './errors'

export class SiteGrants {
  private readonly turn = new Map<string, Set<string>>()
  private readonly session = new Map<string, Set<string>>()
  private readonly opened = new Map<string, Set<string>>()
  private readonly denied = new Map<string, Set<string>>()

  public constructor(private readonly modeOf: (sessionId: string) => PermissionMode | undefined) {}

  public allows(sessionId: string, host: string, own = false): boolean {
    return this.granted(sessionId, host, own) || (this.modeOf(sessionId) === 'bypass' && !isMoneySite(host) && !has(this.denied, sessionId, host))
  }

  private granted(sessionId: string, host: string, own: boolean): boolean {
    return has(this.turn, sessionId, host) || has(this.session, sessionId, host) || (own && has(this.opened, sessionId, host))
  }

  public covers(sessionId: string, host: string, own: boolean): boolean {
    if (this.granted(sessionId, host, own)) return true
    if (has(this.denied, sessionId, host)) throw browserError.userDeclined(host)
    if (isMoneySite(host)) return false
    const mode = this.modeOf(sessionId)
    const opens = own && opensSites(mode)
    if (opens) add(this.opened, sessionId, host)
    return opens || mode === 'bypass'
  }

  public follows(sessionId: string, host: string, own: boolean): boolean {
    return this.granted(sessionId, host, own) || (!has(this.denied, sessionId, host) && this.covers(sessionId, host, own))
  }

  public answered(sessionId: string, host: string, answer: SiteAnswer): void {
    if (answer === 'deny') {
      add(this.denied, sessionId, host)
      this.opened.get(sessionId)?.delete(host)
      throw browserError.userDeclined(host)
    }
    if (answer !== 'once') this.grant(sessionId, host, answer)
  }

  public grant(sessionId: string, host: string, scope: 'turn' | 'session'): void {
    add(scope === 'turn' ? this.turn : this.session, sessionId, host)
  }

  public endTurn(sessionId: string): void {
    for (const book of [this.turn, this.opened, this.denied]) book.delete(sessionId)
  }

  public clear(sessionId: string): void {
    this.endTurn(sessionId)
    this.session.delete(sessionId)
  }
}

function has(book: Map<string, Set<string>>, sessionId: string, host: string): boolean {
  return !!book.get(sessionId)?.has(host)
}

function add(book: Map<string, Set<string>>, sessionId: string, host: string): void {
  const hosts = book.get(sessionId) ?? new Set<string>()
  hosts.add(host)
  book.set(sessionId, hosts)
}

export function webHost(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw browserError.badInput(`${url} isn't an address.`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw chromeError.unsupported(url)
  return parsed.hostname
}

export function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname || undefined
  } catch {
    return undefined
  }
}
