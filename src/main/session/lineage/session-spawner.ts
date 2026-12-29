// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEvent,
  EngineUnavailableReason,
  AgentEngine,
  IsolationSetup,
  OptionOverrides,
  PermissionMode,
  Session,
  StartAnswer,
  StartProposal,
  StartRecord,
  StartSetup
} from '@shared/protocol'
import { sessionRoot } from '@shared/protocol'
import { ENGINE_NAME, modelEngine, sessionEngine } from '@shared/engines'
import { runMode } from '@shared/modes'
import { MAX_RUNNING_CHILDREN, accessWord, noWorktreeNote, startResultText, startTitle, unavailableNote, worktreeNote, type StartResultLine } from '@shared/nesting'
import { stripWtPrefix } from '@shared/worktree-names'
import type { Ports } from '../../ports'
import type { SessionLifecycle } from '../session-lifecycle'
import type { SessionStarts, StartRequest } from '../messaging/cross-session-tools'
import { buildBriefPrompt } from '../../transcript'
import { logger } from '../../platform/logger'
import { REVIEW_STARTS_NO_SESSION } from '../../prompts/review-starts'
import type { StartGateBroker } from './start-gate'
import type { StartPlanner } from './start-planner'
import { markRunContinued } from '../schedule/schedule-hooks'

const slog = logger('session-spawner')

const DEPTH_REFUSAL =
  'Not started: this session was itself started by another session, and sessions only go one level deep. Do the task here, or tell the session that started you what it needs.'

export interface SessionSpawnerDeps {
  ports: Pick<Ports, 'sessionStore' | 'changes' | 'usage'>
  planner: Pick<StartPlanner, 'plan'>
  gate: Pick<StartGateBroker, 'open'>
  lifecycle: Pick<SessionLifecycle, 'createSession'>
  engine: { runTurn(sessionId: string, prompt: string, perCall: OptionOverrides): void }
  modeOf: (session: Session) => PermissionMode
  running: (sessionId: string) => boolean
  emit: (e: AgentEvent) => void
}

export class SessionSpawner implements SessionStarts {
  public constructor(private readonly deps: SessionSpawnerDeps) {}

  public async startSessions(parentId: string, requests: StartRequest[], signal: AbortSignal): Promise<string> {
    const parent = this.deps.ports.sessionStore.getSession(parentId)
    if (!parent) return 'Error: unknown session.'
    if (parent.readOnly) return REVIEW_STARTS_NO_SESSION
    if (parent.parentId) return DEPTH_REFUSAL
    const empty = requests.findIndex((r) => !r.brief.trim())
    if (empty >= 0) return `Error: task ${empty + 1} has no brief. Nothing was started.`
    const proposals = await this.deps.planner.plan(parent, requests)
    const lines: (StartResultLine | undefined)[] = proposals.map(() => undefined)
    const bypass = this.deps.modeOf(parent) === 'bypass'
    const carded = bypass ? proposals.filter((p) => requests[p.index]?.suggested) : proposals
    if (bypass) await this.startAll(parent, proposals.filter((p) => !carded.includes(p)), lines, signal)
    if (carded.length) await this.ask(parent, carded, lines, signal)
    const filled = proposals.map((p, i): StartResultLine => lines[i] ?? { verb: 'not-started', title: p.title, why: { kind: 'ended' } })
    const places = filled.flatMap((l, i) => placeNote(l, proposals[i]?.worktreeBranch, requests[i]?.worktree))
    return startResultText(filled, [...notesFor(proposals), ...places])
  }

  private async ask(parent: Session, proposals: StartProposal[], lines: (StartResultLine | undefined)[], signal: AbortSignal): Promise<void> {
    const inflight: Promise<unknown>[] = []
    const decide = (answer: StartAnswer): Promise<StartRecord> => {
      const proposal = proposals.find((p) => p.index === answer.index)!
      const run = this.decide(parent, proposal, answer).then((line) => {
        lines[answer.index] = line
        return recordOf(proposal.index, line)
      })
      inflight.push(run)
      return run
    }
    await this.deps.gate.open(parent.id, proposals, decide, signal)
    await Promise.allSettled(inflight)
  }

  private async startAll(parent: Session, proposals: StartProposal[], lines: (StartResultLine | undefined)[], signal: AbortSignal): Promise<void> {
    let running = this.runningChildren(parent.id)
    for (const p of proposals) {
      const line = await this.startUnasked(parent, p, signal.aborted, running)
      if (line.verb === 'started') running++
      lines[p.index] = line
    }
  }

  private startUnasked(parent: Session, proposal: StartProposal, ended: boolean, running: number): Promise<StartResultLine> {
    const { title } = proposal
    if (ended) return Promise.resolve({ verb: 'not-started', title, why: { kind: 'ended' } })
    const { unavailable, plan } = proposal
    if (unavailable && unavailable.reason !== 'limit' && plan.engine === unavailable.engine)
      return Promise.resolve({ verb: 'not-started', title, why: { kind: 'failed', message: `${ENGINE_NAME[plan.engine]} isn't available here` } })
    if (running >= MAX_RUNNING_CHILDREN) return Promise.resolve({ verb: 'not-started', title, why: { kind: 'busy' } })
    return this.decide(parent, proposal, { index: proposal.index, choice: 'start' })
  }

  private runningChildren(parentId: string): number {
    const sessions = this.deps.ports.sessionStore.listAllSessions()
    return sessions.filter((s) => s.parentId === parentId && !s.archived && this.deps.running(s.id)).length
  }

  private async decide(parent: Session, proposal: StartProposal, answer: StartAnswer): Promise<StartResultLine> {
    const { title } = proposal
    if (answer.choice === 'decline') return { verb: 'not-started', title, why: { kind: 'declined' } }
    if (answer.choice === 'here') return { verb: 'here', title, brief: proposal.brief }
    markRunContinued(this.deps.ports.sessionStore, parent.id)
    const setup = enforce(proposal, answer.setup ?? proposal.plan)
    try {
      const child = await this.startChild(parent, proposal, setup)
      return { verb: 'started', title, childId: child.id, engine: setup.engine, access: accessWord(proposal.kind, setup.mode, setup.engine), folder: setup.folder }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      slog.warn(`[${parent.id.slice(0, 8)}] start failed: ${message}`, title)
      return { verb: 'not-started', title, why: { kind: 'failed', message } }
    }
  }

  private async startChild(parent: Session, proposal: StartProposal, setup: StartSetup): Promise<Session> {
    const isolation = setup.folder === 'worktree' ? await this.isolationFor(parent, proposal) : undefined
    const options: OptionOverrides = {
      permissionMode: setup.mode,
      ...(setup.model ? { model: setup.model } : {}),
      ...(setup.effort ? { thinking: setup.effort } : {}),
      ...(parent.options?.browserProfile ? { browserProfile: parent.options.browserProfile } : {})
    }
    const child = await this.deps.lifecycle.createSession(parent.projectId, proposal.title, isolation, { engine: setup.engine, options })
    child.parentId = parent.id
    if (proposal.kind === 'review') {
      child.readOnly = 'review'
      if (this.deps.modeOf(parent) === 'bypass') child.looksFreely = true
    }
    if (!isolation && parent.worktree)
      child.worktree = { ...parent.worktree, borrowedFrom: parent.worktree.borrowedFrom ?? parent.id }
    this.deps.ports.sessionStore.upsertSession(child)
    slog.info(`[${parent.id.slice(0, 8)}] started child [${child.id.slice(0, 8)}] (${setup.engine}, ${proposal.kind}, ${isolation ? 'new worktree' : 'here'})`)
    this.deps.emit({ type: 'sessions.refreshed' })
    this.deps.ports.usage?.count('nested.started')
    const parentTitle = startTitle(parent.title, 0)
    const nest = { kind: 'brief' as const, parentId: parent.id, parentTitle, task: proposal.kind }
    this.deps.emit({ type: 'message.injected', sessionId: child.id, from: { title: parentTitle, project: '' }, body: proposal.brief, nest })
    const prompt = buildBriefPrompt({ parentTitle, parentId: parent.id, task: proposal.kind, brief: proposal.brief, target: proposal.target, ownWorktree: !!isolation })
    this.deps.engine.runTurn(child.id, prompt, {})
    return child
  }

  private async isolationFor(parent: Session, proposal: StartProposal): Promise<IsolationSetup | undefined> {
    const branch = proposal.worktreeBranch
    if (!branch) return undefined
    const base = (await this.deps.ports.changes.gitBranch(sessionRoot(parent))) ?? 'main'
    return { branch, createBranch: true, base, name: stripWtPrefix(branch), nested: true }
  }
}

function enforce(proposal: StartProposal, setup: StartSetup): StartSetup {
  const review = proposal.kind === 'review'
  const folder = review || !proposal.worktreeBranch ? 'here' : setup.folder
  const mode = review ? 'default' : runMode(setup.engine, setup.mode)
  const model = setup.model && modelEngine(setup.model) === setup.engine ? setup.model : undefined
  return { engine: setup.engine, folder, mode, ...(model ? { model } : {}), ...(setup.effort ? { effort: setup.effort } : {}) }
}

function recordOf(index: number, line: StartResultLine): StartRecord {
  if (line.verb !== 'started') return { index, title: line.title, verb: line.verb }
  const { title, childId, engine, access } = line
  return { index, title, verb: 'started', childId, engine, access }
}

function placeNote(line: StartResultLine, branch: string | undefined, asked: boolean | undefined): string[] {
  if (line.verb !== 'started') return []
  if (line.folder === 'worktree' && branch) return [worktreeNote(line.title, branch)]
  return asked ? [noWorktreeNote(line.title)] : []
}

function notesFor(proposals: StartProposal[]): string[] {
  const seen = new Map<AgentEngine, EngineUnavailableReason>()
  for (const p of proposals) if (p.unavailable) seen.set(p.unavailable.engine, p.unavailable.reason)
  return [...seen].map(([engine, reason]) => unavailableNote(engine, reason))
}
