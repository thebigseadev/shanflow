// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  Session,
  SessionMap,
  SessionMapAuthor,
  SessionMapBox,
  SessionMapCallNote,
  SessionMapCommand,
  SessionMapCounts,
  SessionMapEvent,
  SessionMapMessage,
  SessionMapOpened,
  SessionMapPlacement,
  SessionMapResult,
  SessionMapView
} from '@shared/protocol'
import { busiestFirst, countTotals, hubOf } from '@shared/session-map/map-counts'
import { mapCallNote, mapDiff } from '@shared/session-map/map-diff'
import { boxesOfSessions, mapSessions, mapWith, shownMap, type BoxOf } from '@shared/session-map/map-family'
import { COUNTED_MS, MAP_UNDO_STEPS } from '@shared/session-map/map-limits'
import { placeSessions } from '@shared/session-map/map-placing'
import { applyMapCommand, EMPTY_SESSION_MAP, isMapRefusal, type SessionMapContent } from '@shared/session-map/map-rules'
import type { ChatStore } from '../ports/chat-store'
import type { SessionMapStore, StoredSessionMap } from '../ports/session-map-store'
import type { SessionStore } from '../ports/session-store'
import { AgentDraft, type SessionMapAgentChange, type SessionMapAgentResult } from './agent-changes'
import { countSessionMessages, readPairMessages } from './session-messages'

const USER: SessionMapAuthor = { kind: 'user' }

export interface SessionMapServiceDeps {
  readonly store: SessionMapStore
  readonly sessions: Pick<SessionStore, 'listSessions' | 'listAllSessions'>
  readonly chat: Pick<ChatStore, 'eachSentSince'>
  emit(event: SessionMapEvent): void
  readonly now?: (() => number) | undefined
}

export class SessionMapService {
  private readonly stored = new Map<string, StoredSessionMap | undefined>()
  private readonly openedThisRun = new Set<string>()
  private readonly undoable = new Map<string, SessionMapContent[]>()
  private readonly now: () => number

  public constructor(private readonly deps: SessionMapServiceDeps) {
    this.now = deps.now ?? Date.now
  }

  public isOn(projectId: string): boolean {
    return this.openedThisRun.has(projectId) || (this.document(projectId).boxes.length > 0 && this.shown(projectId).boxes.length > 0)
  }

  public open(projectId: string): SessionMapOpened {
    this.openedThisRun.add(projectId)
    return { map: this.whole(projectId), views: this.document(projectId).views }
  }

  public shown(projectId: string): SessionMap {
    return shownMap(this.whole(projectId), this.sessions(), projectId)
  }

  public async counts(projectId: string): Promise<SessionMapCounts> {
    const at = this.now()
    return { at, counts: await countSessionMessages(this.deps.chat, this.boxOf(projectId), at - COUNTED_MS) }
  }

  public messages(projectId: string, a: string, b: string): Promise<SessionMapMessage[]> {
    return readPairMessages(this.deps.chat, this.boxOf(projectId), this.now() - COUNTED_MS, [a, b])
  }

  public apply(projectId: string, commands: readonly SessionMapCommand[]): SessionMapResult {
    const before = this.content(projectId)
    const context = this.context(projectId, USER)
    let map = before
    for (const command of commands) {
      const ruling = applyMapCommand(map, command, context)
      if (isMapRefusal(ruling)) return { ok: false, reason: ruling.refused }
      map = ruling
    }
    if (map !== before) this.commit(projectId, map)
    return { ok: true, map: this.whole(projectId) }
  }

  public async applyForAgent(projectId: string, change: SessionMapAgentChange): Promise<SessionMapAgentResult> {
    const draft = (): AgentDraft => new AgentDraft(this.content(projectId), change, this.context(projectId, change.by))
    const counts = draft().newcomers.length > 0 ? await this.counts(projectId) : { counts: [] }
    const { newcomers, withoutNewcomers, refused } = draft()
    const before = this.shown(projectId)
    const placed = this.place(projectId, newcomers, withoutNewcomers, counts)
    const after = { ...withoutNewcomers, boxes: [...withoutNewcomers.boxes, ...placed] }
    const diff = mapDiff(before, shownMap(after, this.sessions(), projectId))
    const call = mapCallNote(change.by.name, diff)
    if (call.changes > 0) this.commit(projectId, after, call)
    return { before, map: this.shown(projectId), added: diff.added, refused }
  }

  public undo(projectId: string): SessionMapResult {
    const last = this.steps(projectId).pop()
    if (!last) return { ok: false, reason: 'nothing_to_undo' }
    this.save(projectId, last)
    this.tell(projectId)
    return { ok: true, map: this.whole(projectId) }
  }

  public saveView(projectId: string, placement: SessionMapPlacement, view: SessionMapView): void {
    this.save(projectId, { views: { ...this.document(projectId).views, [placement]: view } })
  }

  private place(projectId: string, newcomers: string[], map: SessionMapContent, counts: Pick<SessionMapCounts, 'counts'>): SessionMapBox[] {
    const sessions = this.sessions()
    const titles = new Map<string, string>(sessions.map((s) => [s.id, s.title]))
    const totals = countTotals(counts)
    const ranking = busiestFirst(mapSessions(sessions, projectId).map((s) => s.id), totals)
    return placeSessions(newcomers, {
      ...map,
      boxes: shownMap(map, sessions, projectId).boxes,
      hub: hubOf(map.dispatcher, ranking, totals),
      nameOf: (id) => titles.get(id) ?? '',
      counts: counts.counts,
      ranking
    })
  }

  private commit(projectId: string, map: SessionMapContent, call?: SessionMapCallNote): void {
    const before = this.content(projectId)
    this.save(projectId, map)
    this.undoable.set(projectId, [...this.steps(projectId), before].slice(-MAP_UNDO_STEPS))
    this.tell(projectId, call)
  }

  private tell(projectId: string, call?: SessionMapCallNote): void {
    this.deps.emit({ type: 'sessionMap.changed', projectId, map: this.whole(projectId), ...(call ? { call } : {}) })
  }

  private save(projectId: string, changed: Partial<StoredSessionMap>): void {
    const map = { ...this.document(projectId), ...changed }
    this.deps.store.save(projectId, map)
    this.stored.set(projectId, map)
  }

  private load(projectId: string): StoredSessionMap | undefined {
    if (!this.stored.has(projectId)) {
      const saved = this.deps.store.load(projectId)
      const known = new Set<string>(this.deps.sessions.listAllSessions().map((s) => s.id))
      this.stored.set(projectId, saved && mapWith(saved, (id) => known.has(id)))
    }
    return this.stored.get(projectId)
  }

  private document(projectId: string): StoredSessionMap {
    return this.load(projectId) ?? { version: 1, ...EMPTY_SESSION_MAP, views: {} }
  }

  private content(projectId: string): SessionMapContent {
    const { boxes, guidelines, dispatcher } = this.document(projectId)
    return { boxes, guidelines, dispatcher }
  }

  private whole(projectId: string): SessionMap {
    return { ...this.content(projectId), undoSteps: this.steps(projectId).length }
  }

  private steps(projectId: string): SessionMapContent[] {
    return this.undoable.get(projectId) ?? []
  }

  private context(projectId: string, by: SessionMapAuthor): { by: SessionMapAuthor; at: number; boxOf: BoxOf } {
    return { by, at: this.now(), boxOf: this.boxOf(projectId) }
  }

  private boxOf(projectId: string): BoxOf {
    return boxesOfSessions(this.sessions(), projectId)
  }

  private sessions(): Session[] {
    return [...this.deps.sessions.listSessions(), ...this.deps.sessions.listAllSessions().filter((s) => s.archived)]
  }
}
