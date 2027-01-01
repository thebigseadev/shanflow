// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, CreatedRequest, CreatedRequests, OpenRequest, RequestScope, RequestState } from '@shared/protocol'
import type { StoredRequest } from '../store/created-requests'
import { parseRequestUrl, type Made } from './created-links'
import type { HostFacts, HostsRead } from './host-read'

const REREAD_MS = 15_000
const READ_AT_ONCE = 20
const CLOCK_SKEW_MS = 5 * 60_000
const JUST_CREATED_MS = 60 * 60_000
const OPEN: ReadonlySet<RequestState> = new Set(['open', 'draft'])

export interface RequestServiceDeps {
  store: { load(): StoredRequest[]; save(requests: readonly StoredRequest[]): void }
  read(urls: string[]): Promise<HostsRead>
  emit(event: AgentEvent): void
  projectOf(sessionId: string): string | undefined
  now?: () => number
}

const inScope = (r: StoredRequest, scope: RequestScope): boolean =>
  'sessionId' in scope ? r.sessionId === scope.sessionId : r.projectId === scope.projectId

export class RequestService {
  private requests: StoredRequest[]
  private unread: CreatedRequests['unread'] = {}
  private readonly readAt = new Map<string, number>()
  private reading: Promise<void> = Promise.resolve()
  private readonly now: () => number

  public constructor(private readonly deps: RequestServiceDeps) {
    this.requests = deps.store.load()
    this.now = deps.now ?? Date.now
  }

  public list(): CreatedRequests {
    return { requests: this.requests.map(({ since: _since, ...r }) => r), unread: this.unread }
  }

  public openOn(sessionId: string, branch: string): OpenRequest | null {
    const notReadYet = (r: StoredRequest): boolean => r.state === undefined && this.now() - r.createdAt < JUST_CREATED_MS
    const openHere = (r: StoredRequest): boolean => OPEN.has(r.state!) && r.branch === branch
    const found = this.requests.find((r) => r.sessionId === sessionId && (notReadYet(r) || openHere(r)))
    if (!found) return null
    const { url, host, number, title, state } = found
    return { url, host, number, title, state }
  }

  public rowFor(sessionId: string, url: string): CreatedRequest | undefined {
    const projectId = this.deps.projectOf(sessionId)
    const { host, number } = parseRequestUrl(url)
    return projectId ? { url, host, number, sessionId, projectId, createdAt: this.now() } : undefined
  }

  public count(projectId: string): number {
    return this.requests.filter((r) => r.projectId === projectId).length
  }

  public caught(sessionId: string, urls: string[], since: number): Promise<void> {
    return this.inTurn(async () => {
      const fresh = urls.filter((url) => !this.requests.some((r) => r.url === url))
      const rows = fresh.flatMap((url): StoredRequest[] => {
        const row = this.rowFor(sessionId, url)
        return row ? [{ ...row, since }] : []
      })
      if (rows.length) await this.readInto(fresh, rows)
    })
  }

  public found(sessionId: string, made: readonly Made[]): Promise<void> {
    return this.inTurn(async () => {
      const known = new Set(this.requests.map((r) => r.url))
      const rows = made.flatMap(({ url, at }): StoredRequest[] => {
        const row = !known.has(url) && this.rowFor(sessionId, url)
        known.add(url)
        return row ? [{ ...row, createdAt: at, since: at }] : []
      })
      const real = (r: StoredRequest, { facts, unread }: HostsRead): boolean => facts.has(r.url) || !!unread[parseRequestUrl(r.url).hostname]
      if (rows.length) await this.readInto(rows.map((r) => r.url), rows, real)
    })
  }

  public refresh(scope: RequestScope): Promise<void> {
    return this.inTurn(async () => {
      const due = this.requests
        .filter((r) => inScope(r, scope))
        .slice(0, READ_AT_ONCE)
        .filter((r) => r.state !== 'merged' && this.now() - (this.readAt.get(r.url) ?? 0) >= REREAD_MS)
      if (due.length) await this.readInto(due.map((r) => r.url))
    })
  }

  public forgetProject(projectId: string): void {
    this.replace(this.requests.filter((r) => r.projectId !== projectId))
  }

  private inTurn(work: () => Promise<void>): Promise<void> {
    this.reading = this.reading.then(work, work)
    return this.reading
  }

  private async readInto(urls: string[], added: StoredRequest[] = [], real = (_r: StoredRequest, _read: HostsRead) => true): Promise<void> {
    for (const url of urls) this.readAt.set(url, this.now())
    const read = await this.deps.read(urls)
    const { facts, unread } = read
    const before = JSON.stringify(this.unread)
    this.unread = { ...this.unread, ...unread }
    this.replace([...added.filter((r) => real(r, read)), ...this.requests].flatMap((r) => withFacts(r, facts.get(r.url))), JSON.stringify(this.unread) !== before)
  }

  private replace(next: StoredRequest[], unreadChanged = false): void {
    next.sort((a, b) => b.createdAt - a.createdAt)
    const changed = JSON.stringify(next) !== JSON.stringify(this.requests)
    this.requests = next
    if (changed) this.deps.store.save(next)
    if (changed || unreadChanged) this.deps.emit({ type: 'requests.changed', ...this.list() })
  }
}

function withFacts(r: StoredRequest, facts: HostFacts | undefined): StoredRequest[] {
  if (!facts) return [r]
  if (r.since !== undefined && facts.createdAt < r.since - CLOCK_SKEW_MS) return []
  const { since: _since, ...known } = r
  return [{ ...known, ...facts }]
}
