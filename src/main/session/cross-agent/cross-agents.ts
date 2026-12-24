// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { ENGINE_NAME } from '@shared/engines'
import { UNAVAILABLE_WHY } from '@shared/nesting'
import type { ActionCard, AgentEvent, HistoryItem, PermissionMode, Session, WakeTask } from '@shared/protocol'
import type { CrossAgentOutcome, CrossAgentRunner, CrossAgentSpec, Ports } from '../../ports'
import { buildTaskNotification } from '../../transcript'
import { logger } from '../../platform/logger'
import type { EngineGate } from '../lineage/engine-gate'
import { CallCards, CROSS_AGENT_CARDS } from './call-cards'
import type { WriteTree } from './write-tree'
import { agentSpec, EFFORT_LEVEL, writerMode, type AgentAsk } from './agent-spec'

const log = logger('cross-agent')

export interface CrossAgentRequest extends AgentAsk {
  description: string
}

export interface CrossAgentHost {
  permissionMode(session: Session): PermissionMode
  emit(event: AgentEvent): void
  wake(sessionId: string, prompt: string, wake: WakeTask): Promise<void>
  track(sessionId: string, work: Promise<void>): void
}

type CrossAgentPorts = Pick<Ports, 'sessionStore' | 'settings' | 'projectStore' | 'crossAgents' | 'worktreeGit' | 'providers'>

interface Live {
  sessionId: string
  abort: AbortController
}

export class CrossAgents {
  private readonly live = new Map<string, Live>()
  private readonly runs = new Map<string, Record<string, HistoryItem[]>>()
  private readonly efforts = new Map<string, string>()

  public constructor(
    private readonly ports: CrossAgentPorts,
    private readonly engines: Pick<EngineGate, 'unavailable'>,
    private readonly host: CrossAgentHost,
    private readonly calls = new CallCards(CROSS_AGENT_CARDS)
  ) {}

  public noteCard(sessionId: string, card: ActionCard): void {
    this.calls.note(sessionId, card)
  }

  public async start(sessionId: string, req: CrossAgentRequest): Promise<string> {
    const initial = this.ports.sessionStore.getSession(sessionId)
    if (!initial) return 'Error: this session is gone.'
    const requested = this.host.permissionMode(initial)
    const pending = this.calls.starting(sessionId)
    const cardId = await this.calls.take(sessionId, req)
    if (pending.aborted) return 'Not started: stopped.'
    const runner = this.ports.crossAgents?.[req.engine]
    const why = runner ? await this.engines.unavailable(req.engine) : 'missing'
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session || pending.aborted) return 'Not started: stopped.'
    if (!runner || why) {
      return `Not started: ${ENGINE_NAME[req.engine]} isn't available here (${UNAVAILABLE_WHY[why ?? 'missing']}). Tell the user they can set it up in Settings.`
    }
    const taskId = cardId ?? `xa-${randomUUID()}`
    const abort = new AbortController()
    this.live.set(taskId, { sessionId, abort })
    let prepared
    try {
      const mode = writerMode(requested, this.host.permissionMode(session))
      prepared = await agentSpec(this.ports, session, req, { mode, taskId, signal: abort.signal })
    } catch (err) {
      this.live.delete(taskId)
      return 'Not started: ' + (err instanceof Error ? err.message : String(err))
    }
    const { spec, tree } = prepared
    if (abort.signal.aborted) {
      this.live.delete(taskId)
      await tree?.finish()
      return 'Not started: stopped.'
    }
    return this.launch(spec, req, runner, tree)
  }

  private launch(spec: CrossAgentSpec, req: CrossAgentRequest, runner: CrossAgentRunner, tree?: WriteTree): string {
    const sessionId = spec.parentSessionId
    this.efforts.set(spec.taskId, EFFORT_LEVEL[spec.effort])
    this.host.emit({
      type: 'task.started',
      sessionId,
      taskId: spec.taskId,
      toolUseId: spec.taskId,
      description: req.description,
      subagentType: ENGINE_NAME[req.engine],
      taskType: 'local_agent',
      appRun: true,
      prompt: req.prompt,
      startedAt: Date.now(),
      model: spec.model,
      engine: req.engine
    })
    this.host.emit({ type: 'task.updated', sessionId, taskId: spec.taskId, patch: { isBackgrounded: true } })
    this.host.track(sessionId, this.run(spec, req, runner, tree))
    const access = spec.writes ? `It can edit in ${spec.cwd}.` : "It reads and searches but can't change files."
    return `Started "${req.description}" on ${ENGINE_NAME[req.engine]} in the background (task ${spec.taskId}). ${access} Its result reaches you as a task notification when it ends, so don't wait for it or poll.`
  }

  public stop(sessionId: string, taskId: string): boolean {
    const live = this.live.get(taskId)
    if (live?.sessionId !== sessionId) return false
    live.abort.abort()
    return true
  }

  public stopAll(sessionId: string): void {
    this.calls.cancel(sessionId)
    for (const [taskId, live] of this.live) if (live.sessionId === sessionId) this.stop(sessionId, taskId)
  }

  public runsOf(sessionId: string): Record<string, HistoryItem[]> {
    return this.runs.get(sessionId) ?? {}
  }

  public effortOf(taskId: string): string | undefined {
    return this.efforts.get(taskId)
  }

  public dispose(): void {
    this.calls.dispose()
    for (const run of this.live.values()) run.abort.abort()
    this.live.clear()
  }

  public dropSession(sessionId: string): void {
    this.stopAll(sessionId)
    this.calls.drop(sessionId)
    for (const [id, live] of this.live) {
      if (live.sessionId !== sessionId) continue
      this.efforts.delete(id)
      this.live.delete(id)
    }
    for (const taskId of Object.keys(this.runsOf(sessionId))) this.efforts.delete(taskId)
    this.runs.delete(sessionId)
  }

  private async run(spec: CrossAgentSpec, req: CrossAgentRequest, runner: CrossAgentRunner, tree?: WriteTree): Promise<void> {
    const { parentSessionId: sessionId, taskId, model } = spec
    const base = { sessionId, taskId, toolUseId: taskId, description: req.description, subagentType: ENGINE_NAME[req.engine] }
    const outcome = await runner.runCrossAgent(spec, {
      emit: (e) => this.host.emit(e),
      progress: (usage, lastToolName) => this.host.emit({ type: 'task.progress', ...base, usage, model, ...(lastToolName ? { lastToolName } : {}) })
    }).catch((err: unknown): CrossAgentOutcome => {
      log.warn(`[${sessionId.slice(0, 8)}] ${taskId} threw: ${err instanceof Error ? err.message : String(err)}`)
      return { status: 'failed', text: err instanceof Error ? err.message : String(err), history: [], usage: { totalTokens: 0, toolUses: 0, durationMs: 0 } }
    })
    if (tree) outcome.text += '\n\n' + await tree.finish()
    if (spec.signal.aborted) outcome.status = 'stopped'
    if (!this.live.delete(taskId) || !this.ports.sessionStore.getSession(sessionId)) return
    this.runs.set(sessionId, { ...this.runsOf(sessionId), [taskId]: outcome.history })
    const { status, text: result, usage } = outcome
    this.host.emit({ type: 'task.notification', sessionId, taskId, toolUseId: taskId, status, outputFile: '', summary: result, usage })
    log.info(`[${sessionId.slice(0, 8)}] ${taskId} on ${req.engine} ${status} (${usage.toolUses} tools, ${usage.totalTokens} tokens)`)
    if (status === 'stopped') return
    const prompt = buildTaskNotification({ taskId, title: req.description, engine: req.engine, status, result, durationMs: usage.durationMs })
    await this.host.wake(sessionId, prompt, { taskId, toolUseId: taskId, kind: 'agent', title: req.description, status, durationMs: usage.durationMs, engine: req.engine })
  }
}
