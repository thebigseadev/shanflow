// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z, type ZodRawShape } from 'zod'
import type { ScheduleAction, ScheduleDraft, ScheduledTask, ScheduleNote, ScheduleView, ScheduleWhen, Session } from '@shared/protocol'
import type { AppToolServer, ProjectStore, SessionStore } from '../../ports'
import { MESSAGE_BUS_SERVER } from '../../app-mcp-names'
import { REVIEW_CHANGES_NO_SCHEDULE } from '../../prompts/review-starts'
import { ScheduleError, type SavePlan } from '../../schedule/schedule-types'
import type { TurnConfigResolver } from '../turn/turn-config'
import type { ScheduleCoreRef, ScheduleSessionCore } from './schedule-core'
import type { ScheduleGate, ScheduleVerdict } from './schedule-gate'
import { deleteProposal, displayName, saveProposal, type ProposalContext } from './schedule-proposal'
import { DELETE_SHAPE, SAVE_SHAPE, SCHEDULE_TOOLS } from './schedule-tool-defs'

export interface ScheduleToolDeps {
  core: ScheduleCoreRef
  gate: Pick<ScheduleGate, 'open'>
  note: (sessionId: string, note: ScheduleNote) => void
  sessions: Pick<SessionStore, 'getSession'>
  projects: Pick<ProjectStore, 'getProject'>
  config: Pick<TurnConfigResolver, 'effectiveOptions'>
}

const UNAVAILABLE = "Schedules aren't available right now."
const NOT_FOUND = 'not found: no schedule with that id here (list_schedules shows them)'
const IN_PLAN = 'refused: plan mode is on; schedules change only after the user approves a plan'
const DECLINED = 'declined by the user'
const EDITING = 'the user is editing it in the schedule form; it is not saved yet'
const SAVE_UNANSWERED = 'not saved: nobody answered'
const SAVE_CANCELLED = 'not saved: the card closed unanswered'
const STOPPED = 'stopped repeating'
const DELETED = 'deleted; its runs are kept'
const KEPT = 'kept: the user declined deleting it'
const DELETE_UNANSWERED = 'not deleted: nobody answered'
const DELETE_CANCELLED = 'not deleted: the card closed unanswered'

type SaveArgs = z.infer<z.ZodObject<typeof SAVE_SHAPE>>

interface Caller {
  core: ScheduleSessionCore
  session: Session
  ctx: ProposalContext
}

const pad = (n: number): string => String(n).padStart(2, '0')

function localStamp(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const badArgs = (tool: string): string => `Error: invalid arguments for ${tool}.`

function parsed<S extends ZodRawShape>(shape: S, args: Record<string, unknown>): z.infer<z.ZodObject<S>> | null {
  const result = z.object(shape).safeParse(args)
  return result.success ? result.data : null
}

const visible = (task: ScheduledTask, session: Session): boolean =>
  task.projectId === session.projectId && (task.target.kind !== 'session' || task.target.sessionId === session.id)

function whenOf(w: SaveArgs['when']): ScheduleWhen | string {
  if ('cron' in w) return { kind: 'cron', expr: w.cron }
  if ('every_minutes' in w) return { kind: 'every', minutes: w.every_minutes }
  const at = new Date(w.once_at).getTime()
  return Number.isNaN(at) ? `refused: once_at ${JSON.stringify(w.once_at)} isn't a date and time` : { kind: 'once', at }
}

const newKind = (before: ScheduledTask | undefined): 'new-session' | 'kept-session' =>
  before?.target.kind === 'kept-session' ? 'kept-session' : 'new-session'

function draftOf(a: SaveArgs, session: Session, before: ScheduledTask | undefined): ScheduleDraft | string {
  const when = whenOf(a.when)
  if (typeof when === 'string') return when
  const worktree = a.worktree ?? (before?.target.kind !== 'session' && !!before?.target.worktree)
  return {
    id: a.id,
    projectId: session.projectId,
    name: a.name,
    prompt: a.prompt,
    when,
    target: a.target === 'this_session' ? { kind: 'session', sessionId: session.id } : { kind: newKind(before), worktree },
    permissionMode: a.permission_mode
  }
}

const saveAction = (draft: ScheduleDraft): ScheduleAction =>
  draft.id !== undefined ? 'update' : draft.target.kind === 'session' ? 'repeat' : 'create'

function nextRun(view: ScheduleView): string {
  if (!view.enabled) return 'paused'
  return `next run ${view.nextFireAt === null ? 'none' : localStamp(view.nextFireAt)}`
}

class ScheduleTools {
  public constructor(private readonly deps: ScheduleToolDeps) {}

  public async call(origin: string, tool: string, args: Record<string, unknown>, signal: AbortSignal): Promise<string> {
    const caller = this.caller(origin)
    if (!caller) return UNAVAILABLE
    if (tool === 'list_schedules') return JSON.stringify(caller.core.list().filter((t) => visible(t, caller.session)).map(row))
    if (caller.ctx.options.permissionMode === 'plan') return IN_PLAN
    if (tool === 'save_schedule') {
      const a = parsed(SAVE_SHAPE, args)
      return a ? this.save(caller, a, signal) : badArgs(tool)
    }
    if (tool === 'delete_schedule') {
      const a = parsed(DELETE_SHAPE, args)
      return a ? this.delete(caller, a.id, signal) : badArgs(tool)
    }
    return `Error: unknown tool "${tool}" on ${MESSAGE_BUS_SERVER}.`
  }

  private caller(origin: string): Caller | undefined {
    const core = this.deps.core.current
    const session = this.deps.sessions.getSession(origin)
    if (!core || !session) return undefined
    const options = this.deps.config.effectiveOptions(session)
    return { core, session, ctx: { session, options, projects: this.deps.projects, now: Date.now() } }
  }

  private async save(caller: Caller, a: SaveArgs, signal: AbortSignal): Promise<string> {
    const { core, session, ctx } = caller
    if (session.readOnly) return REVIEW_CHANGES_NO_SCHEDULE
    const before = a.id === undefined ? undefined : core.view(a.id)
    if (a.id !== undefined && !(before && visible(before, session))) return NOT_FOUND
    const draft = draftOf(a, session, before)
    if (typeof draft === 'string') return draft
    let plan: SavePlan
    try {
      plan = core.plan(draft, 'agent')
    } catch (err) {
      if (err instanceof ScheduleError) return `refused: ${err.message}`
      throw err
    }
    const action = saveAction(draft)
    const verdict = await this.deps.gate.open(session.id, saveProposal(action, plan, draft.id, ctx), signal)
    return this.settleSave(caller, { action, draft, name: displayName(plan.task) }, verdict)
  }

  private settleSave(
    caller: Caller,
    save: { action: ScheduleAction; draft: ScheduleDraft; name: string },
    verdict: ScheduleVerdict
  ): string {
    const { action, draft, name } = save
    const sessionId = caller.session.id
    const card = { kind: 'card', action, name } as const
    if (verdict.answer === 'cancelled') return SAVE_CANCELLED
    if (verdict.answer === 'edit') return this.noted(sessionId, { ...card, outcome: 'edit' }, EDITING)
    if (verdict.answer === 'expired') return this.noted(sessionId, { ...card, outcome: 'no-answer' }, SAVE_UNANSWERED)
    if (verdict.answer === 'reject') return this.noted(sessionId, { ...card, outcome: 'declined' }, DECLINED)
    const permissionMode = draft.target.kind === 'new-session' ? (verdict.permissionMode ?? draft.permissionMode) : undefined
    let view: ScheduleView
    try {
      view = caller.core.save({ ...draft, permissionMode }, 'agent')
    } catch (err) {
      if (err instanceof ScheduleError) return this.noted(sessionId, { ...card, outcome: 'declined' }, `refused: ${err.message}`)
      throw err
    }
    const accepted: ScheduleNote = {
      ...card,
      outcome: 'accepted',
      summary: view.frequency.summary,
      when: view.when,
      firstAt: view.nextFireAt ?? undefined,
      taskId: view.id
    }
    return this.noted(sessionId, accepted, `saved (id ${view.id}, ${nextRun(view)})`)
  }

  private async delete(caller: Caller, id: string, signal: AbortSignal): Promise<string> {
    const { core, session, ctx } = caller
    const task = core.view(id)
    if (!task || !visible(task, session)) return NOT_FOUND
    if (task.target.kind === 'session') {
      core.endRepeat(id, 'agent')
      return STOPPED
    }
    if (session.readOnly) return REVIEW_CHANGES_NO_SCHEDULE
    const verdict = await this.deps.gate.open(session.id, deleteProposal(task, ctx), signal)
    const card = { kind: 'card', action: 'delete', name: displayName(task) } as const
    if (verdict.answer === 'cancelled') return DELETE_CANCELLED
    if (verdict.answer === 'expired') return this.noted(session.id, { ...card, outcome: 'no-answer' }, DELETE_UNANSWERED)
    if (verdict.answer !== 'approve') return this.noted(session.id, { ...card, outcome: 'declined' }, KEPT)
    core.delete(id)
    return this.noted(session.id, { ...card, outcome: 'accepted' }, DELETED)
  }

  private noted(sessionId: string, note: ScheduleNote, reply: string): string {
    this.deps.note(sessionId, note)
    return reply
  }
}

function row(view: ScheduleView): Record<string, unknown> {
  const repeat = view.target.kind === 'session'
  return {
    id: view.id,
    kind: repeat ? 'repeat' : 'task',
    name: displayName(view),
    prompt: view.prompt,
    frequency: view.frequency.summary,
    nextRun: view.nextFireAt === null ? null : localStamp(view.nextFireAt),
    ...(repeat && view.expiresAt !== undefined ? { ends: localStamp(view.expiresAt) } : {}),
    enabled: view.enabled,
    lastOutcome: view.runs[0]?.outcome ?? null
  }
}

export function scheduleToolServer(deps: ScheduleToolDeps): AppToolServer {
  const tools = new ScheduleTools(deps)
  return { name: MESSAGE_BUS_SERVER, tools: SCHEDULE_TOOLS, call: (origin, tool, args, signal) => tools.call(origin, tool, args, signal) }
}
