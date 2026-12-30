// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { permissionRowId, type AgentEngine, type Api, type HistoryItem, type HistoryPage, type PermissionMode, type PermissionRequest, type PlanDecision, type Session, type Workspace } from '@shared/protocol'
import { isClaudeSession } from '@shared/engines'
import { isConfigCommand, isLoopCommand } from '@shared/slash-commands'
import { answerOnComputer } from '../computer-only'
import { CALLS, fromBase64Url, PHONE_DECISIONS, type PhoneDecision, type CallName, type ChangedFile, type DecidedCard, type FileDiff, type HistoryReply, type NewSessionSetup, type PhoneSession, type PhoneWorkspace, type PushSubscriptionData, type SessionChoice, type SessionChoices, type SessionFile, type SessionLabels } from './wire'
import { CallError, desktopOnly, id, MAX_ID, MAX_TEXT } from './call-error'
import { isPhase3, Phase3Route } from './phase3-route'
import { isPhase4, Phase4Route, type Picks } from './phase4-route'
import { isPushEndpoint } from './push/web-push'
import { photosOf } from './photos'
import { denyCard } from './deny-card'
import { isClaudeEdit } from './phone-card'
import { withoutPictures } from './phone-view'
import type { SessionLedger } from './session-ledger'

export type PhoneCommand =
  | 'listProjects'
  | 'listSessions'
  | 'listRunning'
  | 'getHistory'
  | 'sendPrompt'
  | 'interrupt'
  | 'answerPermission'
  | 'answerPlanDecision'
  | 'answerQuestion'
  | 'answerSendConfirm'
  | 'answerDisambiguation'
  | 'answerElicitation'
  | 'answerStartSessions'
  | 'answerScheduleProposal'
  | 'setQueuePaused'

export type PhoneHandlers = {
  [K in PhoneCommand]: (...args: Parameters<Api[K]>) => Awaited<ReturnType<Api[K]>> | Promise<Awaited<ReturnType<Api[K]>>>
} & PhoneOnlyHandlers

type Reply<T> = T | Promise<T>

export interface PhoneOnlyHandlers {
  getSessionChanges(sessionId: string): Reply<ChangedFile[]>
  getSessionFileDiff(sessionId: string, path: string): Reply<FileDiff | null>
  readSessionFile(sessionId: string, path: string): Reply<SessionFile>
  getNewSessionSetup(projectId: string): Reply<NewSessionSetup>
  startSession(projectId: string, engine: AgentEngine, prompt: string, params: { clientMsgId: string } & Picks): Reply<{ sessionId: string }>
  getSessionChoices(sessionId: string): Reply<SessionChoices>
  setSessionChoice(sessionId: string, choice: SessionChoice, phone: string): Reply<{ appliesNextTurn?: boolean }>
  getSessionLabels(sessions: Session[]): Reply<Record<string, SessionLabels>>
  getWorkspaces(): Reply<Pick<Workspace, 'id' | 'name'>[]>
}

export const UNBUILT: ReadonlySet<string> = new Set<CallName>([])

export interface PhoneCallHost {
  subscribe(sessionId: string): void
  unsubscribe(sessionId: string): void
  forget(): void
  setPush(sub: PushSubscriptionData | null): void
  setAlerts(mode: 'full' | 'plain'): void
  via(sessionId: string, id: string): void
  readonly phone?: string
}

export { CallError }

const MAX_PAGE = 500
const DEFAULT_PAGE = 200

function drawnByEveryPhone(items: HistoryItem[], decided: DecidedCard[]): HistoryItem[] {
  const told = new Set(decided.map((d) => permissionRowId(d.request)))
  return items.filter((i) => i.kind !== 'cancelled' && i.kind !== 'auto-denied' && !(i.kind === 'denied' && told.has(i.id)))
}

const conversationLost = (page: HistoryPage, s: Session): boolean => page.missing === 'gone' || (!!page.missing && isClaudeSession(s))

function stillRunning(item: HistoryItem, running: ReadonlySet<string>): HistoryItem {
  if (item.kind !== 'action' || item.card.status !== 'done' || !running.has(item.card.id)) return item
  return { ...item, card: { ...item.card, status: 'running' } }
}

export class PhoneRouter {
  private readonly phase3: Phase3Route
  private readonly phase4: Phase4Route

  public constructor(
    private readonly handlers: () => PhoneHandlers,
    private readonly ledger: SessionLedger,
    private readonly modeOf: (s: Session) => PermissionMode,
    private readonly shared: (projectId: string) => boolean = () => true
  ) {
    this.phase3 = new Phase3Route(handlers, (args, i) => this.session(args, i), shared)
    this.phase4 = new Phase4Route({ handlers, rows: (s) => this.rows(s), session: (args, i) => this.session(args, i), shared })
  }

  public workspaces(): Promise<PhoneWorkspace[]> {
    return this.phase4.workspaces()
  }

  public static known(call: string): call is CallName {
    return (CALLS as readonly string[]).includes(call)
  }

  public async call(call: CallName, args: unknown[], host: PhoneCallHost): Promise<unknown> {
    const h = this.handlers()
    switch (call) {
      case 'listProjects':
        return (await h.listProjects()).filter((p) => this.shared(p.id))
      case 'listSessions':
        return this.rows(await this.visible())
      case 'listRunning':
        return this.running()
      case 'history':
        return this.history(await this.session(args, 0), args[1])
      case 'sendPrompt':
        return this.send(args, host)
      case 'interrupt':
        return h.interrupt((await this.session(args, 0)).id)
      case 'answerPermission':
        return this.answerPermission(id(args, 0), args[1], host)
      case 'answerPlanDecision':
        return this.answerPlan(id(args, 0), args[1])
      case 'answerQuestion':
        return this.answerQuestion(args)
      case 'setQueuePaused':
        return this.setQueuePaused(args)
      case 'subscribe':
        return host.subscribe((await this.session(args, 0)).id)
      default:
        if (isPhase4(call)) return this.phase4.call(call, args, host)
        return isPhase3(call) ? this.phase3.call(call, args, host) : phoneOnly(call, args, host)
    }
  }

  private async rows(sessions: Session[]): Promise<PhoneSession[]> {
    const labels = await Promise.resolve()
      .then(() => this.handlers().getSessionLabels(sessions))
      .catch((): Record<string, SessionLabels> => ({}))
    return sessions.map((s) => ({ ...this.ledger.withFacts(s), mode: this.modeOf(s), ...(labels[s.id] ? { labels: labels[s.id] } : {}) }))
  }

  private async history(s: Session, opts: unknown): Promise<HistoryReply> {
    const o = (opts ?? {}) as { before?: unknown; limit?: unknown }
    const limit = typeof o.limit === 'number' && Number.isInteger(o.limit) ? Math.min(Math.max(1, o.limit), MAX_PAGE) : DEFAULT_PAGE
    const page = await this.handlers().getHistory(s.id)
    const extras = this.ledger.historyExtras(s.id, page.items)
    const all = drawnByEveryPhone(page.items, extras.decided)
    const end = typeof o.before === 'string' ? Math.max(0, all.findIndex((it) => it.id === o.before)) : all.length
    const start = Math.max(0, end - limit)
    const running = this.ledger.runningActions(s.id)
    const lost = conversationLost(page, s) && !this.ledger.atWork(s)
    return {
      items: all.slice(start, end).map((i) => stillRunning(withoutPictures(i), running)),
      more: start > 0,
      ...extras,
      ...(lost ? { decided: [], missing: 'gone' } : {})
    }
  }

  private async session(args: unknown[], i: number): Promise<Session> {
    const sid = id(args, i)
    const s = (await this.handlers().listSessions()).find((x) => x.id === sid && !x.archived)
    if (!s) throw new CallError('not-found', 'no such session')
    if (!this.shared(s.projectId)) throw new CallError('not-shared', 'project not shared')
    return s
  }

  private async visible(): Promise<Session[]> {
    return (await this.handlers().listSessions()).filter((s) => this.shared(s.projectId))
  }

  private async running(): Promise<string[]> {
    const shown = new Set<string | undefined>((await this.visible()).map((s) => s.agentSessionId))
    return (await this.handlers().listRunning()).filter((sid) => shown.has(sid))
  }

  private async answerQuestion(args: unknown[]): Promise<unknown> {
    const requestId = id(args, 0)
    const reply = answers(args[1])
    const s = await this.session(args, 2)
    const card = this.ledger.openCard(requestId)
    if (card) await this.session([card.sessionId], 0)
    return this.handlers().answerQuestion(requestId, reply, s.id)
  }

  private async send(args: unknown[], host: PhoneCallHost): Promise<unknown> {
    const [, text, params] = args
    const p = params as { clientMsgId?: unknown; steer?: unknown; photos?: unknown } | undefined
    const images = photosOf(p?.photos)
    if (typeof text !== 'string' || (!text.trim() && !images) || text.length > MAX_TEXT) throw new CallError('bad-args', 'text')
    if (typeof p?.clientMsgId !== 'string' || !p.clientMsgId || p.clientMsgId.length > MAX_ID) throw new CallError('bad-args', 'clientMsgId')
    const s = await this.session(args, 0)
    if (isLoopCommand(text)) throw desktopOnly('schedules are made on the computer')
    if (isConfigCommand(text)) throw desktopOnly('settings are changed on the computer')
    if (this.modeOf(s) === 'bypass') throw desktopOnly('bypass session')
    const sent = { clientMsgId: p.clientMsgId, steer: p.steer === true, ...(images ? { attachments: { images } } : {}) }
    const receipt = await this.handlers().sendPrompt(s.id, text, sent)
    host.via(s.id, p.clientMsgId)
    return receipt
  }

  private async setQueuePaused(args: unknown[]): Promise<unknown> {
    if (typeof args[1] !== 'boolean') throw new CallError('bad-args', 'paused')
    const s = await this.session(args, 0)
    if (!args[1] && this.modeOf(s) === 'bypass') throw desktopOnly('bypass session')
    return this.handlers().setQueuePaused(s.id, args[1])
  }

  private async answerPermission(requestId: string, decision: unknown, host: PhoneCallHost): Promise<void> {
    const card = this.ledger.openCard(requestId)
    if (!card?.event || card.kind === 'plan') throw new CallError('not-found', 'already answered')
    await this.session([card.sessionId], 0)
    if (decision === 'deny') await denyCard(this.handlers(), card.event)
    else if (card.event.type !== 'permission.request') throw desktopOnly('answer on the computer')
    else await this.handlers().answerPermission(requestId, allowed(decision, card.event.request))
    host.via(card.sessionId, requestId)
  }

  private async answerPlan(requestId: string, decision: unknown): Promise<unknown> {
    const card = this.ledger.openCard(requestId)
    if (card?.kind !== 'plan') throw new CallError('not-found', 'already answered')
    await this.session([card.sessionId], 0)
    const d = planDecision(decision)
    if (d.kind === 'approve' && d.mode !== 'default') throw desktopOnly('a phone never widens the mode')
    return this.handlers().answerPlanDecision(requestId, d)
  }
}

function allowed(decision: unknown, card: PermissionRequest): PhoneDecision {
  if (!(PHONE_DECISIONS as readonly unknown[]).includes(decision)) throw new CallError('bad-args', 'decision')
  if (answerOnComputer(card)) throw desktopOnly('answer on the computer')
  if (decision !== 'allow-once' && isClaudeEdit(card)) throw desktopOnly('a phone never widens the mode')
  if ((decision === 'allow-session' && card.canSession === false) || (decision === 'allow-turn' && card.canTurn === false))
    throw new CallError('bad-args', 'decision')
  return decision as PhoneDecision
}

function phoneOnly(call: CallName, args: unknown[], host: PhoneCallHost): void {
  switch (call) {
    case 'unsubscribe':
      return host.unsubscribe(id(args, 0))
    case 'forget':
      return host.forget()
    case 'setPush':
      return host.setPush(pushSubscription(args[0]))
    case 'setAlerts':
      if (args[0] !== 'full' && args[0] !== 'plain') throw new CallError('bad-args', 'mode')
      return host.setAlerts(args[0])
    default:
      throw new CallError('unsupported', call)
  }
}

function answers(v: unknown): string[][] | null {
  if (v === null) return null
  if (Array.isArray(v) && v.every((x) => Array.isArray(x) && x.every((y) => typeof y === 'string' && y.length <= MAX_TEXT)))
    return v as string[][]
  throw new CallError('bad-args', 'answers')
}

function planDecision(v: unknown): PlanDecision {
  const d = v as { kind?: unknown; mode?: unknown } | null
  if (d?.kind === 'keep-planning') return { kind: 'keep-planning' }
  if (d?.kind === 'approve' && (d.mode === 'acceptEdits' || d.mode === 'default')) return { kind: 'approve', mode: d.mode }
  throw new CallError('bad-args', 'decision')
}

function pushSubscription(v: unknown): PushSubscriptionData | null {
  if (v === null) return null
  const s = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined
  const p256dh = keyBytes(s?.keys?.p256dh)
  const ok =
    typeof s?.endpoint === 'string' &&
    s.endpoint.length < 2000 &&
    isPushEndpoint(s.endpoint) &&
    p256dh?.length === 65 &&
    p256dh[0] === 4 &&
    keyBytes(s.keys?.auth)?.length === 16
  if (!ok) throw new CallError('bad-args', 'subscription')
  return { endpoint: s.endpoint as string, keys: { p256dh: s.keys!.p256dh as string, auth: s.keys!.auth as string } }
}

function keyBytes(v: unknown): Uint8Array | null {
  if (typeof v !== 'string' || v.length > 100) return null
  try {
    return fromBase64Url(v)
  } catch {
    return null
  }
}
