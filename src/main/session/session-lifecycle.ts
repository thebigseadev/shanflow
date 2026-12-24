// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type {
  AgentEngine,
  AgentEvent,
  IsolationSetup,
  OptionOverrides,
  Project,
  RewindFileRestore,
  RewindFilesPreview,
  RewindResult,
  Session,
  SessionSetup,
  SessionWorktree,
  WorktreeCloseAction
} from '@shared/protocol'
import { ownsWorktree, sessionRoot } from '@shared/protocol'
import { aName, isClaudeSession, knownEngine, sessionEngine } from '@shared/engines'
import type { Awaitable, Ports } from '../ports'
import { logger } from '../platform/logger'
import { requireSession } from './session-lookup'
import { newSessionRecord } from './new-session-record'
import type { NewThreadWarm } from './warm/new-thread-warm'
import { SessionForkRewind } from './session-fork-rewind'
import type { CrossEngineForkHost } from './cross-engine-fork'
import { EnteredWorktrees } from './entered-worktree'
import { NestLifecycle, type DetachedHook } from './lineage/nest-lifecycle'
import type { ScheduleCoreRef } from './schedule/schedule-core'
import type { WorktreeLocks } from './worktree-locks'
import { engineDims } from '../analytics/usage-dims'
import { dayKey } from '../analytics/usage-day'
import { withoutImportCopies } from '../store/import-copies'

const slog = logger('session-manager')

type SessionLifecyclePorts = Pick<
  Ports,
  | 'sessionStore'
  | 'projectStore'
  | 'transcripts'
  | 'subagents'
  | 'interrupted'
  | 'answeredQuestions'
  | 'chatStore'
  | 'settings'
  | 'nestRecords'
  | 'asideRecords'
  | 'worktreeMetaStore'
  | 'carry'
  | 'codexEngine'
  | 'planUsageCache'
  | 'usage'
  | 'providers'
>

export interface SessionLifecycleHost {
  emit: (event: AgentEvent) => void
  sweepSessionState: (sessionId: string) => void
  engine: {
    evictParked: (sessionId: string) => void
    endBackgroundAgents: (sessionId: string) => Promise<void>
    settleRevive: (sessionId: string) => Promise<void>
    detachForMove: (sessionId: string) => void
    takeWarmNewId: (projectId: string) => string | undefined
    newThreads: Pick<NewThreadWarm, 'take'>
    isRunning: (sessionId: string) => boolean
    interrupt: (sessionId: string) => Promise<void>
    carrySeedParams: CrossEngineForkHost['carrySeedParams']
  }
  worktrees: {
    createForSession: (project: Project, isolation: IsolationSetup) => Promise<SessionWorktree>
    closeRuling: (project: Project, wt: SessionWorktree, action: WorktreeCloseAction) => Promise<void>
    locks: Pick<WorktreeLocks, 'sync'>
  }
  rewindFilesCoordinator: {
    preview: (session: Session, promptCheckpointUuid: string) => Promise<RewindFilesPreview>
    restore: (session: Session, promptCheckpointUuid: string) => Promise<RewindFileRestore>
  }
  onDetached?: DetachedHook | undefined
  scheduleCore?: Pick<ScheduleCoreRef, 'current'> | undefined
}

export class SessionLifecycle {
  private readonly forkRewind: SessionForkRewind
  private readonly nest: NestLifecycle

  public constructor(
    private readonly ports: SessionLifecyclePorts,
    private readonly host: SessionLifecycleHost
  ) {
    this.forkRewind = new SessionForkRewind(ports, host)
    this.nest = new NestLifecycle(ports, host.emit, host.onDetached)
  }

  public listSessions(open?: string): Session[] {
    return this.ports.sessionStore.listSessions(open)
  }

  public async createSession(
    projectId: string,
    title?: string,
    isolation?: IsolationSetup,
    setup?: SessionSetup
  ): Promise<Session> {
    const project = this.ports.projectStore.getProject(projectId)
    if (!project) throw new Error(`Unknown project: ${projectId}`)
    const engine = setup?.engine ?? 'claude'
    const worktree = isolation ? await this.host.worktrees.createForSession(project, isolation) : undefined
    const untitled = !title?.trim()
    const pooledId = engine === 'claude' && untitled && !worktree ? this.host.engine.takeWarmNewId(projectId) : undefined
    const warmedId = untitled ? this.host.engine.newThreads.take(projectId, worktree ? undefined : setup) : undefined
    const session: Session = {
      ...newSessionRecord(pooledId ?? warmedId ?? randomUUID(), project, setup),
      ...(title?.trim() ? { title: title.trim(), customTitle: true } : {}),
      ...(worktree ? { worktree } : {})
    }
    this.ports.sessionStore.upsertSession(session)
    this.syncLocks(session)
    this.ports.usage?.count('session.started', { engine })
    if (worktree) this.ports.usage?.count('worktree.started')
    return session
  }

  public resumeSession(sessionId: string): Session {
    const session = requireSession(this.ports, sessionId)
    const now = Date.now()
    if (dayKey(session.lastActiveAt) !== dayKey(now)) this.ports.usage?.count('session.resumed', engineDims(session))
    session.lastActiveAt = now
    this.ports.sessionStore.upsertSession(session)
    new EnteredWorktrees({ ...this.ports, emit: this.host.emit }).leaveIfGone(sessionId)
    return session
  }

  public async forkSession(sessionId: string, promptCheckpointUuid?: string, engine?: AgentEngine, into?: SessionWorktree): Promise<Session> {
    return this.forkRewind.forkSession(sessionId, promptCheckpointUuid, engine, into)
  }

  public rewindSession(sessionId: string, promptCheckpointUuid: string, restoreFiles?: boolean): Promise<RewindResult> {
    return this.forkRewind.rewindSession(sessionId, promptCheckpointUuid, restoreFiles)
  }

  public previewRewindFiles(sessionId: string, promptCheckpointUuid: string): Promise<RewindFilesPreview> {
    return this.forkRewind.previewRewindFiles(sessionId, promptCheckpointUuid)
  }

  public renameSession(sessionId: string, title: string): void {
    const session = requireSession(this.ports, sessionId)
    const trimmed = title.trim()
    if (!trimmed) return
    session.title = trimmed
    session.customTitle = true
    this.ports.sessionStore.upsertSession(session)
    this.host.emit({ type: 'sessions.refreshed' })
    if (session.agentSessionId) {
      void this.ports.transcripts.renameAgentSession(session.agentSessionId, trimmed, sessionRoot(session))
    }
  }

  public async archiveSession(sessionId: string): Promise<void> {
    if (this.isRunningExternal(sessionId)) await this.host.engine.interrupt(sessionId)
    const session = requireSession(this.ports, sessionId)
    session.archived = true
    session.archivedAt = Date.now()
    delete session.pinRank
    this.ports.sessionStore.upsertSession(session)
    slog.info(`[${sessionId.slice(0, 8)}] archived`)
    this.syncLocks(session)
    this.host.scheduleCore?.current?.sessionArchived(sessionId)
    if (session.agentSessionId)
      await this.ports.transcripts.archiveAgentSession?.(sessionRoot(session), session.agentSessionId)
    const children = this.nest.childrenOf(sessionId)
    for (const child of children) await this.archiveSession(child.id)
    if (children.length > 0) this.host.emit({ type: 'sessions.refreshed' })
  }

  public async unarchiveSession(sessionId: string): Promise<void> {
    const session = requireSession(this.ports, sessionId)
    session.archived = false
    delete session.archivedAt
    this.ports.sessionStore.upsertSession(session)
    slog.info(`[${sessionId.slice(0, 8)}] unarchived`)
    this.syncLocks(session)
    if (session.agentSessionId)
      await this.ports.transcripts.unarchiveAgentSession?.(sessionRoot(session), session.agentSessionId)
    const children = this.nest.archivedChildrenOf(sessionId)
    for (const child of children) await this.unarchiveSession(child.id)
    if (children.length > 0) this.host.emit({ type: 'sessions.refreshed' })
  }

  public detachSession(childId: string): void {
    this.nest.detach(childId)
  }

  public listArchivedSessions(): Session[] {
    return withoutImportCopies(this.ports.sessionStore.listAllSessions()).filter((s) => s.archived && knownEngine(s))
  }

  public async deleteSession(sessionId: string, worktree?: WorktreeCloseAction, keepFiles = false): Promise<void> {
    slog.info(`[${sessionId.slice(0, 8)}] deleteSession${worktree ? ` (worktree: ${worktree})` : ''}`)
    if (this.isRunningExternal(sessionId)) await this.host.engine.interrupt(sessionId)
    const closing = this.ports.sessionStore.getSession(sessionId)
    const closingProject = closing && this.ports.projectStore.getProject(closing.projectId)
    this.host.sweepSessionState(sessionId)
    this.ports.chatStore.deleteConversations(sessionId)
    this.ports.nestRecords?.delete(sessionId)
    this.ports.asideRecords?.delete(sessionId)
    const transcriptDeleted = closing?.agentSessionId && !keepFiles
      ? this.dropAgentArtifacts(closing, closing.agentSessionId)
      : false
    const handedOver = closing ? this.nest.releaseBeforeDelete(closing) : false
    this.ports.sessionStore.deleteSession(sessionId)
    this.host.scheduleCore?.current?.sessionRemoved(sessionId)
    await transcriptDeleted
    if (worktree && closing?.worktree && closingProject && ownsWorktree(closing) && !handedOver) {
      await this.host.worktrees.closeRuling(closingProject, closing.worktree, worktree)
    }
    if (closing) this.syncLocks(closing)
  }

  private syncLocks(session: Session): void {
    if (session.worktree) void this.host.worktrees.locks.sync(session.projectId, session.projectPath, [session.worktree.path])
  }

  private dropAgentArtifacts(closing: Session, agentSessionId: string): Awaitable<boolean> {
    this.ports.subagents.delete(agentSessionId)
    this.ports.interrupted.delete(agentSessionId)
    this.ports.answeredQuestions?.delete(agentSessionId)
    return this.ports.transcripts.deleteTranscript(sessionRoot(closing), agentSessionId)
  }

  private isRunningExternal(sessionId: string): boolean {
    const session = this.ports.sessionStore.getSession(sessionId)
    return !!session && !isClaudeSession(session) && this.host.engine.isRunning(sessionId)
  }

  public moveSession(sessionId: string, targetProjectId: string): void {
    const session = requireSession(this.ports, sessionId)
    if (session.projectId === targetProjectId) return
    if (this.nest.isInFamily(session))
      throw new Error('A session in a family can’t move projects — detach it first.')
    if (session.worktree)
      throw new Error('An isolated session cannot move projects — its worktree belongs to this project')
    if (!isClaudeSession(session))
      throw new Error(`${capitalized(aName(sessionEngine(session)))} session can’t move projects — its thread is bound to this folder.`)
    const oldPath = session.projectPath
    const oldProjectId = session.projectId
    this.host.engine.detachForMove(sessionId)
    const res = this.ports.sessionStore.moveSession(sessionId, targetProjectId)
    if (!res) return
    if (session.agentSessionId) {
      const moved = this.ports.transcripts.moveTranscript(oldPath, res.to.path, session.agentSessionId)
      if (!moved && this.ports.transcripts.transcriptExists(oldPath, session.agentSessionId)) {
        slog.warn(
          `[${sessionId.slice(0, 8)}] moveSession: transcript relocation blocked (source ${session.agentSessionId.slice(0, 8)}.jsonl still at old path — target dir already holds that id); rolling back to keep app + CLI consistent`
        )
        const reverted = this.ports.sessionStore.moveSession(sessionId, oldProjectId)
        if (!reverted)
          slog.warn(
            `[${sessionId.slice(0, 8)}] rollback store.moveSession returned undefined — project ${oldProjectId} may have been removed concurrently; session state may be inconsistent`
          )
        this.host.emit({ type: 'sessions.refreshed' })
        return
      }
    }
    this.host.emit({ type: 'sessions.refreshed' })
  }
}

const capitalized = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

