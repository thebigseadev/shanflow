// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { ENGINE_IDS, ENGINE_NAME, sessionEngine } from '@shared/engines'
import { UNAVAILABLE_WHY } from '@shared/nesting'
import type { ActionCard, AgentEngine, HistoryItem, PermissionMode, Session, TaskEndStatus, TaskUsage, ThinkingMode, WorkflowAgentProgress } from '@shared/protocol'
import type { CrossAgentOutcome, CrossAgentRunner, Ports } from '../../ports'
import { buildWorkflowNotification, capScript, parseWorkflowMeta } from '../../transcript'
import type { WorkflowMeta } from '../../transcript/workflow-meta'
import { logger } from '../../platform/logger'
import type { EngineGate } from '../lineage/engine-gate'
import type { CrossAgentHost } from '../cross-agent/cross-agents'
import type { CallCards } from '../cross-agent/call-cards'
import { agentSpec, EFFORT_LEVEL, writerMode, type AgentAsk } from '../cross-agent/agent-spec'
import { parseAnswer, withSchema } from './agent-answer'
import { AGENT_LIMIT, MAX_AGENTS } from '../../ports/workflow-script'
import { runWorkflowScript, scriptError } from './script-sandbox'

const log = logger('workflows')

const MAX_PARALLEL = 4
const PREVIEW = 200
const RESULT_CAP = 60_000
const STOPPED = 'Stopped.'
const EFFORTS: Record<string, ThinkingMode> = { low: 'low', medium: 'medium', high: 'high', extra: 'extra' }

export interface WorkflowRequest {
  script: string
  args?: unknown
}

type WorkflowPorts = Pick<Ports, 'sessionStore' | 'settings' | 'projectStore' | 'worktreeGit' | 'providers' | 'crossAgents' | 'usage' | 'workflowScript'>

interface Run {
  mode: PermissionMode
  sessionId: string
  taskId: string
  title: string
  meta: WorkflowMeta
  abort: AbortController
  rows: WorkflowAgentProgress[]
  startedAt: number
  phase: string
  active: number
  waiting: Array<() => void>
  reports: string[]
  drained?: () => void
}

const failed = (err: unknown): CrossAgentOutcome => ({
  status: 'failed',
  text: err instanceof Error ? err.message : String(err),
  history: [],
  usage: { totalTokens: 0, toolUses: 0, durationMs: 0 }
})

const answerText = (value: unknown): string => (typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? ''))

const labelOf = (opts: Record<string, unknown>, prompt: string): string =>
  (typeof opts.label === 'string' && opts.label.trim()) || prompt.trim().split('\n', 1)[0]!.slice(0, 80) || 'Agent'

export class EngineWorkflows {
  private readonly live = new Map<string, Run>()
  private readonly histories = new Map<string, Record<string, HistoryItem[]>>()
  private readonly efforts = new Map<string, string>()

  public constructor(
    private readonly ports: WorkflowPorts,
    private readonly engines: Pick<EngineGate, 'unavailable'>,
    private readonly host: CrossAgentHost,
    private readonly calls: CallCards<void>
  ) {}

  public noteCard(sessionId: string, card: ActionCard): void {
    this.calls.note(sessionId, card)
  }

  public async start(sessionId: string, req: WorkflowRequest): Promise<string> {
    const session = this.ports.sessionStore.getSession(sessionId)
    if (!session) return 'Error: this session is gone.'
    const mode = this.host.permissionMode(session)
    const pending = this.calls.starting(sessionId)
    const cardId = await this.calls.take(sessionId)
    const bad = await scriptError(req.script)
    if (pending.aborted) return 'Not started: stopped.'
    if (bad) return `Not started: the script has an error: ${bad}. Fix it and start it again.`
    const meta = parseWorkflowMeta(req.script)
    const title = meta.name ?? meta.description ?? 'Workflow'
    const run: Run = { mode, sessionId, taskId: cardId ?? `wf-${randomUUID()}`, title, meta, abort: new AbortController(), rows: [], startedAt: Date.now(), phase: '', active: 0, waiting: [], reports: [] }
    this.live.set(run.taskId, run)
    this.announce(run, req.script)
    this.ports.usage?.count('workflow.started', { engine: sessionEngine(session) })
    this.host.track(sessionId, this.run(run, session, req))
    return `Started workflow "${title}" in the background (task ${run.taskId}). Its result reaches you as a task notification when it ends, so don't wait for it or poll.`
  }

  public stop(sessionId: string, taskId: string): boolean {
    const run = this.live.get(taskId)
    if (run?.sessionId !== sessionId) return false
    run.abort.abort()
    return true
  }

  public stopAll(sessionId: string): void {
    this.calls.cancel(sessionId)
    for (const run of this.live.values()) if (run.sessionId === sessionId) run.abort.abort()
  }

  public historyOf(sessionId: string, agentId: string): HistoryItem[] | undefined {
    return this.histories.get(sessionId)?.[agentId]
  }

  public effortOf(agentId: string): string | undefined {
    return this.efforts.get(agentId)
  }

  public dispose(): void {
    this.calls.dispose()
    for (const run of this.live.values()) run.abort.abort()
    this.live.clear()
  }

  public dropSession(sessionId: string): void {
    this.stopAll(sessionId)
    this.calls.drop(sessionId)
    for (const run of this.live.values()) {
      if (run.sessionId !== sessionId) continue
      for (const row of run.rows) this.efforts.delete(row.agentId!)
      this.live.delete(run.taskId)
    }
    for (const agentId of Object.keys(this.histories.get(sessionId) ?? {})) this.efforts.delete(agentId)
    this.histories.delete(sessionId)
  }

  private announce(run: Run, script: string): void {
    const { sessionId, taskId, title, meta } = run
    const description = meta.description ?? title
    const { phases, phaseDetails, declared } = meta
    this.host.emit({ type: 'workflow.plan', sessionId, toolUseId: taskId, name: title, description, phases, ...(phaseDetails ? { phaseDetails } : {}), declared, script: capScript(script) })
    this.host.emit({ type: 'task.started', sessionId, taskId, toolUseId: taskId, description, taskType: 'local_workflow', appRun: true, workflowName: title, startedAt: run.startedAt })
    this.host.emit({ type: 'task.updated', sessionId, taskId, patch: { isBackgrounded: true } })
  }

  private async run(run: Run, session: Session, req: WorkflowRequest): Promise<void> {
    const host = { agent: (p: string, o: Record<string, unknown>) => this.agent(run, session, p, o), log: (m: string) => this.progress(run, m), phase: (t: string) => void (run.phase = t) }
    const execute = this.ports.workflowScript ?? runWorkflowScript
    const result = await execute(req.script, req.args, host, run.abort.signal).catch((err: unknown) => ({ ok: false as const, error: String(err) }))
    const status: TaskEndStatus = run.abort.signal.aborted ? 'stopped' : result.ok ? 'completed' : 'failed'
    run.abort.abort()
    if (run.active) await new Promise<void>((done) => { run.drained = done })
    if (this.live.get(run.taskId) !== run) return
    this.progress(run)
    this.live.delete(run.taskId)
    if (!this.ports.sessionStore.getSession(run.sessionId)) return
    const answer = (result.ok ? answerText(result.value) : result.error).slice(0, RESULT_CAP)
    const text = [answer, ...run.reports.filter((report) => !answer.includes(report))].join('\n\n')
    await this.end(run, status, text)
  }

  private async end(run: Run, status: TaskEndStatus, text: string): Promise<void> {
    const { sessionId, taskId, title, rows, meta } = run
    this.host.emit({ type: 'task.notification', sessionId, taskId, toolUseId: taskId, status, outputFile: '', summary: text, usage: this.usage(run) })
    log.info(`[${sessionId.slice(0, 8)}] ${taskId} ${status} (${rows.length} agents)`)
    if (status === 'stopped') return
    const durationMs = Date.now() - run.startedAt
    const prompt = buildWorkflowNotification({ taskId, title, status, result: text, durationMs, agents: rows.length })
    const phases = meta.phases.length ? { phases: meta.phases.length } : {}
    await this.host.wake(sessionId, prompt, { taskId, toolUseId: taskId, kind: 'workflow', title, status, durationMs, ...phases, agents: rows.length })
  }

  private async agent(run: Run, session: Session, prompt: string, opts: Record<string, unknown>): Promise<unknown> {
    if (run.rows.length >= MAX_AGENTS) throw new Error(AGENT_LIMIT)
    const ask = askOf(session, prompt, opts)
    const index = run.rows.length
    const at = run.meta.phases.indexOf(run.phase) + 1
    const row: WorkflowAgentProgress = {
      index,
      label: labelOf(opts, prompt),
      ...(at ? { phaseIndex: at } : {}),
      phaseTitle: run.phase,
      agentId: `${run.taskId}:${index}`,
      state: 'queued',
      engine: ask.engine,
      promptPreview: prompt.slice(0, PREVIEW)
    }
    run.rows.push(row)
    this.progress(run)
    await this.slot(run)
    try {
      return await this.runAgent(run, row, ask, opts.schema)
    } catch (err) {
      if (run.abort.signal.aborted) row.state = 'skipped'
      else this.fail(run, row, err instanceof Error ? err.message : String(err))
      throw err
    } finally {
      this.free(run)
    }
  }

  private async runner(engine: AgentEngine): Promise<CrossAgentRunner> {
    const runner = this.ports.crossAgents?.[engine]
    const why = runner ? await this.engines.unavailable(engine) : 'missing'
    if (!runner || why) throw new Error(`${ENGINE_NAME[engine]} isn't available here: ${UNAVAILABLE_WHY[why ?? 'missing']}.`)
    return runner
  }

  private async runAgent(run: Run, row: WorkflowAgentProgress, ask: AgentAsk, schema: unknown): Promise<unknown> {
    if (run.abort.signal.aborted) throw new Error(STOPPED)
    const runner = await this.runner(ask.engine)
    const prompt = schema === undefined ? ask.prompt : withSchema(ask.prompt, schema)
    const current = this.ports.sessionStore.getSession(run.sessionId)
    if (!current || run.abort.signal.aborted) throw new Error(STOPPED)
    const mode = writerMode(run.mode, this.host.permissionMode(current))
    const { spec, tree } = await agentSpec(this.ports, current, { ...ask, prompt }, { mode, taskId: row.agentId!, signal: run.abort.signal })
    if (run.abort.signal.aborted) {
      if (tree) run.reports.push(await tree.finish())
      throw new Error(STOPPED)
    }
    Object.assign(row, { state: 'running', model: spec.model, startedAt: Date.now() })
    this.efforts.set(row.agentId!, EFFORT_LEVEL[spec.effort])
    this.keep(run, row.agentId!, ask.prompt)
    this.progress(run)
    const outcome = await this.outcome(run, row, runner, spec)
    this.keep(run, row.agentId!, ask.prompt, outcome.history)
    if (tree) {
      const report = row.label + ': ' + await tree.finish()
      run.reports.push(report)
      if (schema === undefined) outcome.text += '\n\n' + report
    }
    if (outcome.status === 'stopped') throw new Error(STOPPED)
    if (outcome.status === 'failed') throw new Error(outcome.text || 'The agent failed.')
    const answer = schema === undefined ? outcome.text : parseAnswer(outcome.text)
    Object.assign(row, { state: 'done', resultPreview: outcome.text.slice(0, PREVIEW) })
    this.progress(run)
    return answer
  }

  private async outcome(run: Run, row: WorkflowAgentProgress, runner: CrossAgentRunner, spec: Parameters<CrossAgentRunner['runCrossAgent']>[0]): Promise<CrossAgentOutcome> {
    const measure = (usage: TaskUsage): void => {
      if (usage.totalTokens) row.tokens = usage.totalTokens
      row.toolCalls = usage.toolUses
    }
    const outcome = await runner
      .runCrossAgent(spec, { emit: () => undefined, progress: (usage) => (measure(usage), this.progress(run)) })
      .catch(failed)
    measure(outcome.usage)
    row.durationMs = Date.now() - (row.startedAt ?? Date.now())
    return outcome
  }

  private keep(run: Run, agentId: string, prompt: string, history: HistoryItem[] = []): void {
    if (this.live.get(run.taskId) === run) this.histories.set(run.sessionId, { ...this.histories.get(run.sessionId), [agentId]: [{ kind: 'user', text: prompt }, ...history] })
  }

  private fail(run: Run, row: WorkflowAgentProgress, reason: string): never {
    Object.assign(row, { state: 'failed', error: reason })
    this.progress(run)
    throw new Error(reason)
  }

  private progress(run: Run, summary?: string): void {
    const { sessionId, taskId, meta, title } = run
    if (this.live.get(taskId) !== run) return
    const workflowAgents = run.rows.map((r) => ({ ...r }))
    this.host.emit({ type: 'task.progress', sessionId, taskId, toolUseId: taskId, description: meta.description ?? title, usage: this.usage(run), workflowAgents, ...(summary ? { summary } : {}) })
  }

  private usage(run: Run): TaskUsage {
    const sum = (f: (r: WorkflowAgentProgress) => number | undefined): number => run.rows.reduce((n, r) => n + (f(r) ?? 0), 0)
    return { totalTokens: sum((r) => r.tokens), toolUses: sum((r) => r.toolCalls), durationMs: Date.now() - run.startedAt }
  }

  private async slot(run: Run): Promise<void> {
    if (run.active < MAX_PARALLEL) run.active++
    else await new Promise<void>((resume) => run.waiting.push(resume))
  }

  private free(run: Run): void {
    const next = run.waiting.shift()
    if (next) return next()
    if (--run.active === 0) run.drained?.()
  }
}

function askOf(session: Session, prompt: string, opts: Record<string, unknown>): AgentAsk {
  const engine = opts.engine === undefined ? sessionEngine(session) : (opts.engine as AgentEngine)
  if (!ENGINE_IDS.includes(engine)) throw new Error(`Unknown engine "${String(opts.engine)}": use "claude", "codex" or "antigravity".`)
  const effort = opts.effort === undefined ? undefined : EFFORTS[String(opts.effort)]
  if (opts.effort !== undefined && !effort) throw new Error(`Unknown effort "${String(opts.effort)}": use "low", "medium", "high" or "extra".`)
  const model = typeof opts.model === 'string' ? opts.model : undefined
  return { engine, prompt, model, effort, writes: opts.writes === true, worktree: opts.worktree === true }
}
