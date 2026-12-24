// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { statSync } from 'fs'
import { ownRoot, type HistoryPage, type SearchHit, type Session } from '@shared/protocol'
import { isClaudeSession } from '@shared/engines'
import { MAX_READ_BYTES, movedInOnePass, transcriptPath } from '../transcript'
import { rewindVersion } from '../transcript/rewind-sidecar'
import { yieldToEventLoop } from '../transcript/stream'
import { SearchTextCache, type CachedSession } from './search-text-cache'
import { mayMention, readClaudePage, searchTranscripts, type ScanItems, type SearchableSession } from './transcript-search'

interface Indexed extends CachedSession {
  projectPath: string
  transcript?: string
  large?: true
  missing?: true
}

export class SearchIndex {
  private readonly texts: SearchTextCache<Indexed>
  private queue: Indexed[] = []
  private filling = false
  private searching = 0
  private readonly paths = new Map<string, string>()

  public constructor(history: (sessionId: string) => Promise<HistoryPage>, texts?: SearchTextCache<Indexed>) {
    this.texts =
      texts ??
      new SearchTextCache<Indexed>((s) => (s.transcript ? readClaudePage(s.transcript, s.agentSessionId) : history(s.sessionId)))
  }

  public async search(sessions: readonly Session[], query: string): Promise<SearchHit[]> {
    const indexed = this.indexedAll(sessions)
    this.searching++
    try {
      return await searchTranscripts(indexed.map((s) => this.searchable(s)), query)
    } finally {
      this.searching--
      if (query.trim()) this.fill(indexed)
    }
  }

  public warm(sessions: readonly Session[]): void {
    this.paths.clear()
    this.fill(this.indexedAll(sessions))
  }

  private searchable(s: Indexed): SearchableSession {
    return { ...s, read: (query) => this.read(s, query) }
  }

  private async read(s: Indexed, query: string): Promise<ScanItems | null> {
    if (s.missing) return null
    if (this.texts.has(s) || !s.transcript) return this.texts.items(s)
    const mentions = (): Promise<boolean> => mayMention(s.transcript!, query).catch(() => false)
    if (!s.large) return (await mentions()) ? this.texts.items(s) : null
    const held = this.texts.recent(s, RECENT_MS)
    return held && !(await mentions()) ? held : this.texts.items(s)
  }

  private indexedAll(sessions: readonly Session[]): Indexed[] {
    const findMoved = movedInOnePass()
    return sessions.flatMap((s) => (s.agentSessionId ? [this.indexedOf(s, s.agentSessionId, findMoved)] : []))
  }

  private indexedOf(s: Session, agentSessionId: string, findMoved: ReturnType<typeof movedInOnePass>): Indexed {
    const base = { sessionId: s.id, agentSessionId, lastActiveAt: s.lastActiveAt ?? 0, projectPath: ownRoot(s) }
    if (!isClaudeSession(s)) return base
    const transcript = this.paths.get(agentSessionId) ?? transcriptPath(base.projectPath, agentSessionId, findMoved)
    this.paths.set(agentSessionId, transcript)
    const st = statSync(transcript, { throwIfNoEntry: false })
    if (!st) return { ...base, missing: true }
    const version = `${st.size}:${st.mtimeMs}`
    return { ...base, transcript, version, rewinds: rewindVersion(agentSessionId), ...(st.size > MAX_READ_BYTES && { large: true }) }
  }

  private fill(sessions: Indexed[]): void {
    this.queue = [...sessions].sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    if (this.filling) return
    this.filling = true
    void (async () => {
      try {
        while (this.queue.length && !this.texts.full) await this.drain()
      } finally {
        this.filling = false
      }
    })()
  }

  private async drain(): Promise<void> {
    for (let s = this.queue.shift(); s && !this.texts.full; s = this.queue.shift()) {
      if (s.missing || this.texts.has(s) || this.texts.recent(s, RECENT_MS)) continue
      while (this.searching) await pause()
      await this.texts.items(s)
      await yieldToEventLoop()
    }
  }
}

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))
const RECENT_MS = 60_000
