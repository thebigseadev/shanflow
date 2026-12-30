// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import type { AgentEvent } from '@shared/protocol'
import { coalesceDeltas, DELTA_COALESCE_MS, OUTPUT_COALESCE_MS, type CoalescedEmit } from '../platform/delta-coalescer'
import { logger } from '../platform/logger'
import type { AgentReport, AgentRun, StartTurnParams, SteerControl, SteerStopVerdict, TurnEnd } from '../ports'
import { steerTraits } from '../steer-traits'
import { errorCode, failureNotice, startErrorCopy, ThreadBusyElsewhereError } from './errors'
import { canonicalPaths } from './options'
import { logOtherCodex } from './other-codex'
import { guarded, runResult, SERVER_LOST, type RunCore, type RunResult } from './run-hosts'
import type { CodexRunDeps } from './run-deps'
import { buildRunParts, type RunParts } from './run-parts'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { Turn } from './server/protocol/v2/Turn'
import type { CodexServerHandle } from './server/supervisor'
import { interruptOrphaned, type StopMode } from './stop'
import type { ThreadListener } from './thread-router'
import { AttachedPrompt } from './attached-prompt'
import { resumeThreadOf } from './thread-open'
import { TurnAgents } from './turn-agents'
import { Deferred } from './waiters'

const log = logger('codex/turn')

export function startCodexTurn(deps: CodexRunDeps, params: StartTurnParams): AgentRun {
  return new CodexRun(deps, canonicalPaths(params))
}

export class CodexRun implements AgentRun {
  public readonly done: Promise<RunResult>
  public readonly steering: SteerControl = {
    push: (p) => this.parts.steer.push(p),
    recoverOnStop: () => this.recoverSteersOnStop()
  }
  private readonly turnId = randomUUID()
  private readonly outcome = new Deferred<RunResult>()
  private readonly startedTurn = new Deferred<string | undefined>()
  private readonly emit: CoalescedEmit
  private readonly parts: RunParts
  private readonly bindings: Array<() => void> = []
  private readonly agents: TurnAgents
  private readonly listener: ThreadListener = {
    onNotification: (n) => this.onFrame(n),
    onServerRequest: (req) => this.parts.requests.handle(req),
    onServerLost: () => this.serverLost()
  }
  private detachBus = (): void => undefined
  private returned: SteerStopVerdict[] = []
  private stopFlow: Promise<void> | undefined
  private handle: CodexServerHandle | undefined
  private threadId: string | undefined
  private latched = false
  private silent = false
  private ended = false
  private finished = false
  private reported: TurnEnd | undefined
  private attached: AttachedPrompt | undefined

  public constructor(
    private readonly deps: CodexRunDeps,
    private readonly params: StartTurnParams
  ) {
    const { sessionId, status } = params
    this.done = this.outcome.promise
    this.emit = coalesceDeltas((e) => this.emitUnlessSilent(e), DELTA_COALESCE_MS, OUTPUT_COALESCE_MS)
    const core = this.core()
    this.agents = new TurnAgents(core, () => this.parts, { listener: this.listener, silence: () => (this.silent = true) })
    this.parts = buildRunParts(deps, params, core, { onTurnEnd: (turn) => this.onTurnEnd(turn), agents: this.agents })
    const wake = params.wake
    this.emit({ type: 'turn.started', sessionId, turnId: this.turnId, steerTraits: steerTraits(this.steering), ...(wake ? { wake } : {}) })
    status.turnAnnounced(params.attach ? 'self-started' : 'app')
    if (params.attach) this.attach(params.attach.turnId)
    else void Promise.resolve().then(() => this.run())
  }

  public interrupt(): Promise<void> { return this.stopWith('stop') }

  public generateSessionTitle(prompt: string): Promise<string | null> {
    return this.deps.titles?.title({ ...this.params, prompt }) ?? Promise.resolve(null)
  }

  public adoptedTitle(title: string): void {
    if (this.threadId !== undefined) void this.deps.titles?.name(this.threadId, title)
  }

  private async recoverSteersOnStop(): Promise<SteerStopVerdict[]> {
    this.latchStop()
    if (this.parts.frames.parentLive()) await this.parts.stopper.interruptParent()
    return this.parts.steer.recoverOnStop()
  }

  public resendReply(): void {
    for (const e of this.parts.normalizer.replySoFar()) this.emit(e)
  }

  public agentReported(report: AgentReport): void { this.agents.landed(report) }

  public stopBackgroundTask(taskId: string): Promise<void> { return this.parts.subAgents.stop(taskId) }

  public kill(): void {
    this.silent = true
    this.parts.requests.cancelAll('kill')
    this.parts.steer.returnUnfolded()
    if (this.deps.disposing()) {
      this.keepPartial()
      this.latchStop()
      this.ended = true
      this.finish()
      return
    }
    void this.stopWith('kill')
    this.outcome.resolve(runResult(this.parts.normalizer.compacted))
  }

  private stopWith(mode: StopMode): Promise<void> {
    if (this.ended) return this.stopFlow ?? Promise.resolve()
    const flow = this.parts.stopper.stop(mode)
    if (this.stopFlow === undefined) {
      this.stopFlow = flow
      if (this.threadId !== undefined) this.deps.registry.trackStop(this.threadId, flow)
      void flow.then(() => this.end())
    }
    return flow
  }

  private async run(): Promise<void> {
    if (this.ended || this.latched) return this.abandon()
    try {
      const host = { stopped: () => this.latched, ended: () => this.ended, bind: this.bind.bind(this) }
      const codexTurnId = await this.parts.start(host)
      if (codexTurnId === null) return this.end()
      if (codexTurnId === undefined) return this.abandon()
      if (this.ended) return this.deps.disposing() ? undefined : interruptOrphaned(this.handle, this.threadId, codexTurnId, this.params.sessionId)
      this.emit({ type: 'api.requesting', sessionId: this.params.sessionId })
      this.parts.frames.start(codexTurnId)
      this.startedTurn.resolve(codexTurnId)
    } catch (err) {
      this.startFailed(err)
    }
  }

  private attach(turnId: string): void {
    const handle = this.deps.current?.()
    const threadId = resumeThreadOf(this.params)
    if (!handle || threadId === undefined) return this.abandon()
    this.attached = new AttachedPrompt(this.params.sessionId, turnId)
    this.parts.outcomes.anchorAt(turnId)
    this.bind(threadId, handle, false)
    this.parts.frames.start(turnId)
    this.startedTurn.resolve(turnId)
  }

  private bind(threadId: string, handle: CodexServerHandle, opened = true): void {
    for (const release of this.bindings.splice(0)) release()
    this.handle = handle
    this.threadId = threadId
    if (opened) this.deps.loaded.mark(threadId, handle.generation, this.parts.opener.shape(handle))
    this.parts.frames.bind(threadId)
    const { sessionId, cwd } = this.params
    const sink = { sessionId, cwd, emit: (e: AgentEvent): void => this.emitUnlessSilent(e), commandsEnded: this.params.onCommandsEnded }
    this.detachBus = this.deps.appTools.attach(threadId, this.turnId)
    this.bindings.push(this.deps.router.attach(threadId, this.listener), this.deps.registry.register(threadId, this, sink), this.detachBus)
    this.deps.router.markOwn(threadId)
  }

  private onFrame(n: ServerNotification): void {
    for (const e of this.attached?.rows(n) ?? []) this.emit(e)
    if (this.parts.requests.observe(n)) return
    this.agents.observe(n)
    this.parts.frames.accept(n)
  }

  private startFailed(err: unknown): void {
    if (this.ended) return
    const { message, failure, authReason } = failureNotice(startErrorCopy(err))
    if (this.latched) log.info(`[${this.params.sessionId.slice(0, 8)}] start ended under Stop (${errorCode(err)})`, message)
    else {
      this.returned = this.parts.steer.returnUnfolded()
      this.reported = this.parts.outcomes.fail(message, failure, authReason)
      if (err instanceof ThreadBusyElsewhereError) void logOtherCodex(this.deps.reaper.table, this.deps.current?.()?.pid)
    }
    this.abandon()
  }

  private serverLost(): void {
    this.parts.frames.serverLost()
    this.parts.requests.cancelAll('lost')
    this.agents.ended()
    if (this.ended || this.latched) return
    if (this.deps.disposing()) {
      this.silent = true
      this.keepPartial()
    } else {
      this.returned = this.parts.steer.returnUnfolded()
      this.parts.subAgents.settleStopped()
      this.reported = this.parts.outcomes.fail(SERVER_LOST)
    }
    this.abandon()
  }

  private onTurnEnd(turn: Turn): void {
    if (this.ended) return
    const work = this.parts.meter.turnEnded(this.latched ? { ...turn, status: 'interrupted' } : turn, this.threadId)
    if (this.latched) return
    this.parts.opener.turnEnded()
    this.returned = this.parts.steer.returnUnfolded()
    const completed = turn.status === 'completed'
    this.agents.turnEnded(completed)
    this.reported = this.parts.outcomes.turnEnded(turn, work)
    if (!completed) this.stopFlow = this.parts.stopper.stopChildren()
    this.end()
    if (completed) this.agents.tellUnread()
  }

  private keepPartial(): void {
    this.parts.normalizer.keepPartial(this.params.onInterruptedPartial)
  }

  private abandon(): void {
    this.startedTurn.resolve(undefined)
    this.end()
  }

  private end(): void {
    if (this.ended) return
    this.ended = true
    if (this.stopFlow) void this.stopFlow.then(() => this.finish())
    else this.finish()
  }

  private finish(): void {
    if (this.finished) return
    this.finished = true
    this.startedTurn.resolve(undefined)
    this.agents.close()
    const { turnId, returned } = this
    const { normalizer } = this.parts
    const end: TurnEnd = this.reported ?? { end: this.latched ? 'interrupted' : 'completed' }
    const extra = returned.length ? { returnedSteers: returned } : {}
    this.parts.keepChanges()
    guarded(this.params.sessionId, 'onTurnComplete', () =>
      this.params.onTurnComplete?.({ turnId, ...end, needsContinue: false, compacted: normalizer.compacted, ...extra })
    )
    for (const release of this.bindings.splice(0)) release()
    this.outcome.resolve({ ...runResult(normalizer.compacted), ...this.parts.opener.continuation() })
  }

  private latchStop(): void {
    this.latched = true
    this.detachBus()
    this.parts.normalizer.suspendContent()
    this.parts.requests.cancelAll('stop')
  }

  private emitUnlessSilent(e: AgentEvent): void {
    if (!this.silent) this.params.emit(e)
  }

  private core(): RunCore {
    const { deps, params } = this
    return {
      sessionId: params.sessionId,
      turnId: this.turnId,
      cwd: params.cwd,
      deps,
      params,
      frames: () => this.parts.frames,
      normalizer: () => this.parts.normalizer,
      emit: (e) => this.emit(e),
      flushDeltas: () => this.emit.flush(),
      latchStop: () => this.latchStop(),
      flags: () => ({ latched: this.latched, ended: this.ended && !this.agents.working, silent: this.silent }),
      threadId: () => this.threadId,
      server: () => this.handle,
      codexTurnId: () => this.startedTurn.promise,
      codexTurnIdWithin: (ms) => this.startedTurn.within(ms, undefined),
      anchor: () => this.parts.outcomes.anchor
    }
  }
}
