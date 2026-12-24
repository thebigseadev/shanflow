// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryItem, HistoryPage } from '@shared/protocol'
import type { ScanItems as Items, SearchableSession } from './transcript-search'

const MAX_CHARS = 64_000_000
const NEGATIVE_MS = 30_000

export type CachedSession = Pick<SearchableSession, 'sessionId' | 'agentSessionId' | 'lastActiveAt'> & { version?: string; rewinds?: number }
type Entry = { key: string; rewinds: number | undefined; activeAt: number; chars: number; items: Items; readAt: number }

const keyOf = (s: CachedSession): string => `${s.agentSessionId}@${s.version ?? s.lastActiveAt}#${s.rewinds ?? 0}`
const charsOf = (items: Items): number => items.reduce((n, it) => n + (it?.kind === 'user' || it?.kind === 'assistant' ? it.text.length : 0), 0)

function textOnly(items: readonly HistoryItem[]): Items {
  const kept = new Array<HistoryItem | undefined>(items.length)
  items.forEach((it, i) => {
    if (it.kind === 'user') kept[i] = { kind: 'user', text: it.text }
    else if (it.kind === 'assistant') kept[i] = { kind: 'assistant', text: it.text }
  })
  return kept
}

export class SearchTextCache<S extends CachedSession = CachedSession> {
  private readonly texts = new Map<string, Entry>()
  private chars = 0
  private readonly failed = new Map<string, { key: string; until: number }>()
  private readonly reading = new Map<string, { key: string; done: Promise<Items | null> }>()

  public constructor(
    private readonly read: (s: S) => Promise<HistoryPage>,
    private readonly now: () => number = Date.now,
    private readonly maxChars = MAX_CHARS
  ) {}

  public has(s: S): boolean {
    return this.texts.get(s.agentSessionId)?.key === keyOf(s)
  }

  public recent(s: S, ms: number): Items | undefined {
    const text = this.texts.get(s.agentSessionId)
    return text && text.rewinds === s.rewinds && this.now() - text.readAt < ms ? text.items : undefined
  }

  public get full(): boolean {
    return this.chars >= this.maxChars * 0.9
  }

  public items(s: S): Promise<Items | null> {
    const id = s.agentSessionId
    const key = keyOf(s)
    const text = this.texts.get(id)
    if (text?.key === key) return Promise.resolve(this.remember(id, text))
    const miss = this.failed.get(id)
    if (miss?.key === key && miss.until > this.now()) return Promise.resolve(null)
    const open = this.reading.get(id)
    if (open) return open.key === key ? open.done : open.done.then(() => this.items(s))
    return this.load(s, key)
  }

  private load(s: S, key: string): Promise<Items | null> {
    const id = s.agentSessionId
    const done = this.read(s)
      .then(
        (page) => {
          const items = textOnly(page.items)
          return this.remember(id, { key, rewinds: s.rewinds, activeAt: s.lastActiveAt, chars: charsOf(items), items, readAt: this.now() })
        },
        () => this.fail(id, key)
      )
      .finally(() => this.reading.delete(id))
    this.reading.set(id, { key, done })
    return done
  }

  private fail(id: string, key: string): null {
    this.failed.set(id, { key, until: this.now() + NEGATIVE_MS })
    return null
  }

  private remember(id: string, entry: Entry): Items {
    this.failed.delete(id)
    this.forget(id)
    this.texts.set(id, entry)
    this.chars += entry.chars
    while (this.chars > this.maxChars && this.texts.size > 1) this.forget(this.stalest())
    return entry.items
  }

  private forget(id: string): void {
    this.chars -= this.texts.get(id)?.chars ?? 0
    this.texts.delete(id)
  }

  private stalest(): string {
    let stalest: [string, Entry] | undefined
    for (const kept of this.texts) if (!stalest || kept[1].activeAt < stalest[1].activeAt) stalest = kept
    return stalest![0]
  }
}
