// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asAgentSessionId, type AppSettings, type Project, type Session, type SessionId } from '@shared/protocol'
import { knownEngine, sessionEngine } from '@shared/engines'
import { STAMPED_OPTIONS, stampedOptions } from '@shared/options'
import { nextPinRank, ranksInOrder } from '@shared/pins'
import { withoutImportCopies } from './import-copies'
import type { Persistence } from './store'

export class SessionsStore {
  private hidden: { ids: string[]; size: number; set: Set<string> } | undefined

  public constructor(
    private readonly persist: Persistence,
    private readonly sweepEphemeralEffort: (sessionId: string) => void,
    private readonly appSettings?: () => AppSettings
  ) {}

  public stampUnstamped(): void {
    const unstamped = this.data.sessions.filter((s) => knownEngine(s) && STAMPED_OPTIONS.some((k) => s.options?.[k] === undefined))
    for (const session of unstamped) this.stamp(session)
    this.persist.save('sessions', ...unstamped.map((s) => s.id))
  }

  private stamp(session: Session): void {
    if (!this.appSettings || !knownEngine(session)) return
    const project = this.data.projects.find((p) => p.id === session.projectId)
    session.options = stampedOptions(sessionEngine(session), this.appSettings(), project?.settings, session.options)
  }

  private get data(): Persistence['data'] {
    return this.persist.data
  }

  public withBatch<T>(fn: () => T): T {
    return this.persist.withBatch(fn)
  }

  public listSessions(open?: string): Session[] {
    return withoutImportCopies(this.data.sessions, open)
      .filter((s) => !s.archived && knownEngine(s))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  }

  public listAllSessions(): Session[] {
    return [...this.data.sessions]
  }

  public getSession(id: string): Session | undefined {
    return this.data.sessions.find((s) => s.id === id)
  }

  public findByAgentSessionId(agentSessionId: string): Session | undefined {
    return this.data.sessions.find((s) => s.agentSessionId === agentSessionId)
  }

  public upsertSession(session: Session): void {
    const i = this.data.sessions.findIndex((s) => s.id === session.id)
    if (i >= 0) this.data.sessions[i] = session
    else {
      this.stamp(session)
      this.data.sessions.push(session)
    }
    this.persist.save('sessions', session.id)
  }

  public repointAgentSessionId(sessionId: string, agentSessionId: string): void {
    const session = this.data.sessions.find((s) => s.id === sessionId)
    if (!session || session.agentSessionId === agentSessionId) return
    if (session.agentSessionId) this.hide(session.agentSessionId)
    session.agentSessionId = asAgentSessionId(agentSessionId)
    this.persist.save('sessions', sessionId)
  }

  public retireAgentSessionId(sessionId: string): void {
    const session = this.data.sessions.find((s) => s.id === sessionId)
    const old = session?.agentSessionId
    if (!session || !old) return
    this.hide(old)
    delete session.agentSessionId
    this.persist.save('sessions', sessionId)
  }

  public deleteSession(id: string): void {
    const session = this.data.sessions.find((s) => s.id === id)
    this.sweepEphemeralEffort(id)
    if (!session) return
    if (session.agentSessionId) this.hide(session.agentSessionId)
    this.data.sessions = this.data.sessions.filter((s) => s.id !== id)
    this.persist.save('sessions', id)
    this.dropFromOrder(session.projectId, id)
  }

  private hide(agentSessionId: string): void {
    if (this.data.hiddenAgentSessionIds.includes(agentSessionId)) return
    this.data.hiddenAgentSessionIds.push(agentSessionId)
    this.persist.save('hiddenAgentSessionIds', agentSessionId)
  }

  private dropFromOrder(projectId: string, sessionId: string): void {
    const project = this.data.projects.find((p) => p.id === projectId)
    if (!project?.sessionOrder?.includes(sessionId)) return
    project.sessionOrder = project.sessionOrder.filter((id) => id !== sessionId)
    this.persist.save('projects', projectId)
  }

  public moveSession(sessionId: string, targetProjectId: string): { from: Session; to: Project } | undefined {
    const session = this.data.sessions.find((s) => s.id === sessionId)
    const target = this.data.projects.find((p) => p.id === targetProjectId)
    if (!session || !target || session.projectId === targetProjectId) return undefined
    this.dropFromOrder(session.projectId, sessionId)
    if (target.sessionOrder) {
      target.sessionOrder = [...target.sessionOrder, sessionId]
      this.persist.save('projects', target.id)
    }
    session.projectId = target.id
    session.projectPath = target.path
    delete session.groupId
    this.persist.save('sessions', sessionId)
    return { from: session, to: target }
  }

  public isHidden(agentSessionId: string): boolean {
    const ids = this.data.hiddenAgentSessionIds
    if (this.hidden?.ids !== ids || this.hidden.size !== ids.length) this.hidden = { ids, size: ids.length, set: new Set(ids) }
    return this.hidden.set.has(agentSessionId)
  }

  public saveSessionOrder(projectId: string, orderedIds: string[]): Project | undefined {
    const project = this.data.projects.find((p) => p.id === projectId)
    if (!project) return undefined
    project.sessionOrder = orderedIds
    this.persist.save('projects', projectId)
    return project
  }

  public saveSendTrust(sessionId: string, targets: string[]): void {
    const session = this.data.sessions.find((s) => s.id === sessionId)
    if (!session) return
    if (targets.length) session.trustedSendTargets = [...targets]
    else delete session.trustedSendTargets
    this.persist.save('sessions', sessionId)
  }

  public pinSession(sessionId: string, pinned: boolean): void {
    const session = this.data.sessions.find((s) => s.id === sessionId)
    if (!session || session.archived || session.parentId) return
    if (pinned) session.pinRank ??= nextPinRank(this.data.sessions)
    else delete session.pinRank
    this.persist.save('sessions', sessionId)
  }

  public savePinOrder(sessionIds: SessionId[]): void {
    const ranks = ranksInOrder(this.data.sessions, sessionIds)
    for (const s of this.data.sessions) if (ranks.has(s.id)) s.pinRank = ranks.get(s.id)
    this.persist.save('sessions', ...ranks.keys())
  }
}
