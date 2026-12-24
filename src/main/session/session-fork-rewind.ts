// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEngine,
  RewindFileRestore,
  RewindFilesPreview,
  RewindResult,
  Session,
  SessionWorktree
} from '@shared/protocol'
import { asAgentSessionId, sessionRoot } from '@shared/protocol'
import { ENGINE_NAME, capsOf, isClaudeSession, sessionEngine } from '@shared/engines'
import type { CarrySource, ForkFate, Ports, RewindFate } from '../ports'
import type { RewindPlan } from '../history/history'
import { logger } from '../platform/logger'
import { requireSession } from './session-lookup'
import { CrossEngineFork, type CrossEngineForkHost } from './cross-engine-fork'
import { forkOnto, type ForkTo } from './fork-onto'
import { ForkRefused, forkErrorCode, type ForkProgress } from './fork-failure'

const slog = logger('session-fork-rewind')

type SessionForkRewindPorts = Pick<
  Ports,
  'sessionStore' | 'transcripts' | 'interrupted' | 'answeredQuestions' | 'carry' | 'codexEngine' | 'antigravityEngine' | 'planUsageCache' | 'usage'
>

export interface SessionForkRewindHost {
  engine: CrossEngineForkHost & {
    isRunning: (sessionId: string) => boolean
    evictParked: (sessionId: string) => void
    endBackgroundAgents: (sessionId: string) => Promise<void>
    settleRevive: (sessionId: string) => Promise<void>
  }
  rewindFilesCoordinator: {
    preview: (session: Session, promptCheckpointUuid: string) => Promise<RewindFilesPreview>
    restore: (session: Session, promptCheckpointUuid: string) => Promise<RewindFileRestore>
  }
}

export class SessionForkRewind {
  private readonly crossEngine: CrossEngineFork

  public constructor(
    private readonly ports: SessionForkRewindPorts,
    private readonly host: SessionForkRewindHost
  ) {
    this.crossEngine = new CrossEngineFork(ports, host.engine)
  }

  public async forkSession(sessionId: string, promptCheckpointUuid?: string, engine?: AgentEngine, into?: SessionWorktree): Promise<Session> {
    const source = requireSession(this.ports, sessionId)
    const from = sessionEngine(source)
    const progress: ForkProgress = { stage: 'check' }
    try {
      return await this.fork(source, { anchor: promptCheckpointUuid, target: engine ?? from, into }, progress)
    } catch (err) {
      const at = promptCheckpointUuid === undefined ? 'end' : 'prompt'
      slog.warn(`[${sessionId.slice(0, 8)}] fork failed: from=${from} to=${engine ?? from} at=${at} stage=${progress.stage} code=${forkErrorCode(err)}`)
      throw err
    }
  }

  private async fork(source: Session, to: ForkTo, progress: ForkProgress): Promise<Session> {
    const sessionId = source.id
    const { anchor, target, into } = to
    if (anchor === undefined && this.host.engine.isRunning(sessionId)) throw new ForkRefused(`Cannot fork a running session: ${sessionId}`, 'running')
    const own = sessionEngine(source)
    if (target !== own) {
      const crossed = await this.crossEngine.fork(source, to, progress)
      this.ports.usage?.count('fork.made', { fork: 'other-engine' })
      return crossed
    }
    if (!capsOf(own).fork) throw new ForkRefused(`Fork isn’t available for ${ENGINE_NAME[own]} sessions yet.`, 'unsupported')
    const fork = forkOnto(source, own, Date.now(), into)
    progress.stage = 'copy'
    const { agentSessionId } = source
    const forkedId = agentSessionId && (await this.copyConversation({ agentSessionId, anchor, cwd: sessionRoot(source) }, fork))
    if (forkedId) fork.agentSessionId = asAgentSessionId(forkedId)
    if (forkedId && source.carried) fork.carried = { ...source.carried }
    this.ports.sessionStore.upsertSession(fork)
    slog.info(
      `[${fork.id.slice(0, 8)}] forked from ${sessionId.slice(0, 8)}` +
        (forkedId ? ` at ${anchor?.slice(0, 8) ?? 'its end'}` : ' (nothing precedes the prompt — fresh session)')
    )
    this.ports.usage?.count('fork.made', { fork: 'same-engine' })
    return fork
  }

  private async copyConversation({ agentSessionId, anchor, cwd }: CarrySource, fork: Session): Promise<string | undefined> {
    const { transcripts, interrupted, answeredQuestions } = this.ports
    const root = sessionRoot(fork)
    const fate: ForkFate = await transcripts.forkBefore(agentSessionId, anchor, cwd)
    if (fate.kind !== 'forked') return undefined
    if (root !== cwd) transcripts.moveTranscript(cwd, root, fate.agentSessionId)
    interrupted.copy(agentSessionId, fate.agentSessionId)
    answeredQuestions?.copy(agentSessionId, fate.agentSessionId)
    await transcripts.renameAgentSession(fate.agentSessionId, fork.title, root)
    return fate.agentSessionId
  }

  public async rewindSession(sessionId: string, promptCheckpointUuid: string, restoreFiles?: boolean): Promise<RewindResult> {
    const result = await this.rewind(sessionId, promptCheckpointUuid, restoreFiles)
    this.ports.usage?.count('rewind.made')
    return result
  }

  private async rewind(sessionId: string, promptCheckpointUuid: string, restoreFiles?: boolean): Promise<RewindResult> {
    const session = requireSession(this.ports, sessionId)
    if (this.host.engine.isRunning(sessionId)) throw new Error(`Cannot rewind a running session: ${sessionId}`)
    const engine = sessionEngine(session)
    if (!capsOf(engine).rewind) throw new Error(`Rewind isn’t available for ${ENGINE_NAME[engine]} sessions yet.`)
    if (!isClaudeSession(session)) return this.rewindThread(session, promptCheckpointUuid)
    if (session.agentSessionId) await this.ports.transcripts.warmChain?.(sessionRoot(session), session.agentSessionId)
    const plan = this.planInPlace(session, promptCheckpointUuid)
    const fileRestore = restoreFiles
      ? await this.host.rewindFilesCoordinator.restore(session, promptCheckpointUuid)
      : undefined
    await this.host.engine.settleRevive(sessionId)
    if (this.host.engine.isRunning(sessionId)) throw new Error(`A turn started while the session rewound: ${sessionId}`)
    this.host.engine.evictParked(sessionId)
    await this.host.engine.endBackgroundAgents(sessionId)
    const rewoundAgentId = plan && this.rewindTranscriptInPlace(session, promptCheckpointUuid)
    if (rewoundAgentId) session.agentSessionId = asAgentSessionId(rewoundAgentId)
    else {
      this.ports.sessionStore.retireAgentSessionId?.(sessionId)
      delete session.agentSessionId
    }
    session.lastActiveAt = Date.now()
    this.ports.sessionStore.upsertSession(session)
    slog.info(
      `[${sessionId.slice(0, 8)}] rewound ` +
        (rewoundAgentId
          ? `in place (cut before ${promptCheckpointUuid.slice(0, 8)}; same session ${rewoundAgentId.slice(0, 8)}, resumes at branch point next turn)`
          : '(nothing precedes the prompt — fresh session)')
    )
    return fileRestore ? { session, fileRestore } : { session }
  }

  private async rewindThread(session: Session, anchor: string): Promise<RewindResult> {
    const { sessionStore, transcripts, interrupted, answeredQuestions } = this.ports
    const old = session.agentSessionId
    const rewinding = old ? transcripts.rewindBefore?.(old, anchor, session.projectPath) : Promise.resolve<RewindFate>({ kind: 'fresh' })
    const fate = await (rewinding ?? Promise.reject(new Error(`Rewind isn’t available for ${ENGINE_NAME[sessionEngine(session)]} sessions yet.`)))
    if (fate.kind !== 'reverted' && this.host.engine.isRunning(session.id)) throw new Error(`A turn started while the session rewound: ${session.id}`)
    if (fate.kind === 'forked') {
      if (old) {
        interrupted.copy(old, fate.agentSessionId)
        answeredQuestions?.copy(old, fate.agentSessionId)
      }
      sessionStore.repointAgentSessionId?.(session.id, fate.agentSessionId)
      session.agentSessionId = asAgentSessionId(fate.agentSessionId)
    } else if (fate.kind === 'fresh') {
      sessionStore.retireAgentSessionId?.(session.id)
      delete session.agentSessionId
    }
    session.lastActiveAt = Date.now()
    sessionStore.upsertSession(session)
    slog.info(`[${session.id.slice(0, 8)}] rewound the ${ENGINE_NAME[sessionEngine(session)]} thread before ${anchor.slice(0, 8)}: ${fate.kind}`)
    return { session }
  }

  private planInPlace(source: Session, promptCheckpointUuid: string): RewindPlan | undefined {
    if (!source.agentSessionId) return undefined
    const plan = this.ports.transcripts.planRewind(sessionRoot(source), source.agentSessionId, promptCheckpointUuid)
    if (!plan) throw new Error(`Can’t rewind to before ${promptCheckpointUuid}: nothing before it can be resumed`)
    return 'fresh' in plan ? undefined : plan
  }

  private rewindTranscriptInPlace(source: Session, promptCheckpointUuid: string): string | undefined {
    if (!source.agentSessionId) return undefined
    const recorded = this.ports.transcripts.recordRewind(sessionRoot(source), source.agentSessionId, promptCheckpointUuid)
    return recorded ? source.agentSessionId : undefined
  }

  public previewRewindFiles(sessionId: string, promptCheckpointUuid: string): Promise<RewindFilesPreview> {
    return this.host.rewindFilesCoordinator.preview(requireSession(this.ports, sessionId), promptCheckpointUuid)
  }
}
