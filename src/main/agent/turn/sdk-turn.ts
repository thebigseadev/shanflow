// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'fs'
import type { Query, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import { createInputQueue, type InputQueue } from '../../input-queue'
import type { SdkMessage } from '../messages'
import { logger } from '../../platform/logger'
import type { AgentRun, StartTurnParams } from '../types'
import { steerTraits } from '../../steer-traits'
import { TurnTiming } from './timing'
import { coalesceDeltas } from '../../platform/delta-coalescer'
import { BackgroundTaskTracker } from './background-tasks'
import { HeldNotices } from './held-notices'
import { buildTurnCollaborators, seedMessage, seedResumedPlan, type TurnCollaborators } from './turn-collaborators'
import { SteerSurface } from './steer-surface'
import { StopSurface } from './stop-surface'
import * as outcomes from './turn-outcomes'
import { awaitMcpGate, type McpGateDeps } from './mcp-gate'
import { ApiActivity, type PlanUsageMemory } from '../plan-usage'
import { generateSessionTitle } from './title-generator'
import { loginShellEnvReady } from '../env'
import { startClaude } from '../start-claude'
import { ignoredNotice } from '../own-settings'
import { endLeftoverEngine } from '../leftover-engine'
import { turnSpawnEnv } from './options'

const tlog = logger('agent/turn')
const ENDED_UNREAD = 'Claude Code ended before it replied'

export interface ClaudeRunDeps {
  planUsage: PlanUsageMemory
}

export class SdkTurn {
  private readonly sessionId: string
  private readonly emit: StartTurnParams['emit']
  private readonly revive: boolean
  private readonly ready: Promise<void>
  private resolveReady!: () => void
  private rejectReady!: (e: unknown) => void

  private readonly timing: TurnTiming
  private readonly abort = new AbortController()
  private readonly bgTasks = new BackgroundTaskTracker()
  private readonly notices = new HeldNotices()
  private readonly apiActivity = new ApiActivity()
  private stderrTail = ''
  private agentSessionId: string
  private handle: Query | undefined

  private readonly input: InputQueue<SDKUserMessage>
  private readonly collab: TurnCollaborators
  private readonly stop: StopSurface
  private readonly steer: SteerSurface
  private readonly ends: outcomes.OutcomeDeps

  public constructor(
    private readonly params: StartTurnParams,
    deps: ClaudeRunDeps
  ) {
    this.sessionId = params.sessionId
    this.timing = new TurnTiming(this.sessionId)
    this.emit = coalesceDeltas((e) =>
      params.emit(e.type === 'turn.started' ? { ...e, steerTraits: steerTraits(this.steer.control()) } : e)
    )
    this.revive = params.revive ?? false
    this.ready = new Promise<void>((res, rej) => {
      this.resolveReady = res
      this.rejectReady = rej
    })
    this.agentSessionId = params.resume ?? ''
    const handle = (): Query | undefined => this.handle
    this.input = createInputQueue(seedMessage(params), {
      held: true,
      onConsume: () => this.steer.resumeRouter()
    })
    this.collab = buildTurnCollaborators({
      params,
      emit: this.emit,
      timing: this.timing,
      abort: this.abort,
      bgTasks: this.bgTasks,
      notices: this.notices,
      apiActivity: this.apiActivity,
      planUsage: deps.planUsage,
      input: this.input,
      handle,
      stderrTail: () => this.stderrTail,
      onStderr: (chunk) => {
        this.stderrTail = (this.stderrTail + chunk).slice(-4000)
      },
      onSdkInit: (id) => {
        this.agentSessionId = id
      },
      onCommandLifecycle: (state, uuid) => this.stop.onCommandLifecycle(state, uuid)
    })
    const { generations, router, settings } = this.collab
    const base = { sessionId: this.sessionId, emit: this.emit, handle, input: this.input, generations, router }
    this.stop = new StopSurface({
      ...base,
      bgTasks: this.bgTasks,
      notices: this.notices,
      abort: this.abort,
      onInterruptedPartial: params.onInterruptedPartial
    })
    this.steer = new SteerSurface({
      ...base,
      status: params.status,
      settings,
      sendNow: this.collab.sendNow,
      notePause: this.collab.notePause,
      agentSessionId: () => this.agentSessionId
    })
    this.ends = {
      sessionId: this.sessionId,
      emit: this.emit,
      status: params.status,
      abort: this.abort,
      input: this.input,
      bgTasks: this.bgTasks,
      generations,
      checkpoints: this.collab.checkpoints,
      actions: this.collab.actions,
      stderrTail: () => this.stderrTail,
      sawInit: () => this.timing.sawInit(),
      announceInterrupted: () => this.stop.announceInterrupted()
    }
  }

  public run(): AgentRun {
    const done = this.runLoop()
    const { generations, controls, aside } = this.collab
    return {
      interrupt: () => this.interrupt(),
      done,
      steering: this.steer.control(),
      applyLiveMode: (mode) => this.steer.applyLiveMode(mode),
      close: (tasksEnd) => {
        if (tasksEnd) this.bgTasks.settle(this.params.emit, this.sessionId, Date.now(), tasksEnd)
        this.stop.close()
      },
      isOpenAndEmpty: () => this.input.isOpenAndEmpty(),
      hasPendingTurns: () => generations.hasPendingTurns(),
      pendingGenerationStreaming: () => generations.headHasStreamed(),
      pendingGenerationExecuting: () => generations.headHasStarted(),
      reapMergeOrphan: () => generations.dropHeadPendingTurn(),
      kill: () => this.stop.abort('killed'),
      openSteps: () => this.collab.sendNow.openSteps(),
      resendReply: () => this.resendReply(),
      hasBackgroundTasks: () => this.bgTasks.size > 0,
      backgroundTaskCount: () => this.bgTasks.size,
      stopBackgroundTask: (taskId) => this.stop.stopBackgroundTask(taskId),
      endBackgroundAgents: () => this.stop.endBackgroundAgents(),
      readTaskOutput: (taskId) => controls.readTaskOutput(taskId),
      mcpServerStatus: () => controls.mcpServerStatus(),
      reconnectMcpServer: (name) => controls.reconnectMcpServer(name),
      toggleMcpServer: (name, enabled) => controls.toggleMcpServer(name, enabled),
      mcpAuthenticate: (name) => controls.mcpAuthenticate(name),
      mcpClearAuth: (name) => controls.mcpClearAuth(name),
      planUsage: () => controls.planUsage(),
      apiActiveAt: () => this.apiActivity.lastAt(),
      askSideQuestion: (ask, signal) => aside.ask(ask, signal),
      generateSessionTitle: (d) => generateSessionTitle(this.sessionId, this.handle, d),
      listCommands: () => controls.listCommands(),
      listOutputStyles: () => controls.listOutputStyles(),
      skillListingTokens: () => controls.skillListingTokens(),
      listAgents: () => controls.listAgents(),
      rewindFiles: (id, opts) => controls.rewindFiles(id, opts),
      ready: this.revive ? this.ready : undefined
    }
  }

  private interrupt(): Promise<void> {
    return this.stop.interrupt()
  }

  private resendReply(): void {
    const { id: itemId, text } = this.collab.router.streamingPartial()
    const turnId = this.collab.generations.currentTurnId()
    if (text) this.emit({ type: 'assistant.partial', sessionId: this.sessionId, turnId, text, itemId })
  }

  private handleAbort(): outcomes.TurnOutcome {
    return outcomes.handleAbort(this.ends)
  }

  private async runLoop(): Promise<outcomes.TurnOutcome> {
    if (this.revive) return this.reviveLoop()
    this.emitStarted()
    try {
      const handle = await this.spawn()
      await awaitMcpGate(this.mcpGate(), handle)
      await this.consume(handle)
      if (this.endedUnread()) {
        this.params.onStartFailed?.()
        return outcomes.handleFailure(this.ends, new Error(ENDED_UNREAD))
      }
      return outcomes.runOutcome(this.collab.generations)
    } catch (err) {
      if (this.abort.signal.aborted) return this.handleAbort()
      if (!this.timing.sawInit()) this.params.onStartFailed?.()
      return outcomes.handleFailure(this.ends, this.folderGone() ?? err)
    }
  }

  private folderGone(): Error | undefined {
    return existsSync(this.params.cwd) ? undefined : new outcomes.FolderGoneError(this.params.cwd)
  }

  private endedUnread(): boolean {
    return !this.timing.sawInit() && !this.abort.signal.aborted && this.collab.generations.hasPendingTurns()
  }

  private async reviveLoop(): Promise<outcomes.TurnOutcome> {
    try {
      const handle = await this.spawn()
      await awaitMcpGate(this.mcpGate(), handle)
      tlog.info(`[${this.sessionId.slice(0, 8)}] revive ready — parked warm (promptless resume)`)
      this.resolveReady()
      await this.consume(handle)
      return outcomes.runOutcome(this.collab.generations)
    } catch (err) {
      this.rejectReady(err)
      return this.abort.signal.aborted ? this.handleAbort() : outcomes.handleFailure(this.ends, this.folderGone() ?? err)
    }
  }

  private mcpGate(): McpGateDeps {
    const expected = this.params.expectedMcpServers ?? []
    return { sessionId: this.sessionId, input: this.input, abort: this.abort, expected, env: turnSpawnEnv(this.params) }
  }

  private emitStarted(): void {
    const wake = this.params.wake
    this.emit({ type: 'turn.started', sessionId: this.sessionId, turnId: this.collab.generations.seedTurnId, ...(wake ? { wake } : {}) })
    this.params.status.turnAnnounced('app')
  }

  private async spawn(): Promise<Query> {
    const gone = this.folderGone()
    if (gone) throw gone
    await loginShellEnvReady()
    if (this.params.resume) await endLeftoverEngine(this.params.resume)
    await seedResumedPlan(this.params, this.collab.actions)
    this.timing.markSpawn()
    tlog.info(
      `[${this.sessionId.slice(0, 8)}] spawn model=${this.params.model} resume=${this.params.resume ? 'yes' : 'fresh'} perm=${this.params.permissionMode}`
    )
    const options = { ...this.collab.options, env: turnSpawnEnv(this.params) }
    this.handle = await startClaude({ prompt: this.input.iterable, options }, ignoredNotice(this.sessionId, this.emit))
    this.collab.settings.seed()
    return this.handle
  }

  private async consume(handle: Query): Promise<void> {
    for await (const msg of handle) {
      const m = msg as SdkMessage
      this.params.onRawSdkMessage?.(m)
      this.bgTasks.observe(m)
      this.apiActivity.observe(m)
      if (m.type === 'system' && (m.subtype === 'task_started' || m.subtype === 'background_tasks_changed')) {
        tlog.info(`[${this.sessionId.slice(0, 8)}] ${m.subtype} → ${this.bgTasks.size} bg task(s) live`)
      }
      this.collab.checkpoints.observe(m)
      this.collab.sendNow.observe(m)
      this.collab.router.route(m)
    }
    outcomes.settleOpenWork(this.ends)
  }
}
