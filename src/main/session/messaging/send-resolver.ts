// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import {
  messagingProjectScope,
  type AgentEvent,
  type ChildReportRow,
  type FamilyRelation,
  type MsgCandidate,
  type SendCheckIn,
  type SendDelivery,
  type SendOutcome,
  type Session
} from '@shared/protocol'
import { familyRelation, startTitle } from '@shared/nesting'
import { sessionEngine } from '@shared/codex'
import type { PeerSendOptions, Ports } from '../../ports'
import type { ConfirmVerdict, MessagingBroker, SendDraft } from './messaging'
import type { AgentSessionRow } from './cross-session-tools'
import type { TurnHost } from './messaging-delivery'
import { UnifiedQueue, type QueuedMessage } from './message-queue'
import type { PeerLoopGuard } from './peer-loop-guard'
import type { CarryResult, InjectedMessage } from './message-delivery'
import { outcomeSaid } from './send-outcome'
import { offeredFor, pickTarget } from './target-match'
import { liveSteering } from '../turn/live-steering'
import { messageTitle } from '../../transcript'
import { FAMILY_NOTE, sendHeld, TRUSTED_NOTE } from '../../message-card'
import { logger } from '../../platform/logger'

const dlog = logger('send-resolver')

const SEND_ABORTED = 'Cancelled: the call ended before the send was confirmed — nothing was sent.'

interface ConfirmedSend {
  from: Session
  target: Session
  body: string
  title: string | undefined
  needsResponse: boolean | undefined
  delivery: SendDelivery
  heldId?: string | undefined
}

const skipMark = (auto: boolean, relation: FamilyRelation | undefined): { relation?: FamilyRelation; trusted?: true } =>
  !auto ? {} : relation ? { relation } : { trusted: true }

const skipNote = (auto: boolean, relation: FamilyRelation | undefined): string =>
  !auto ? '' : relation ? FAMILY_NOTE[relation] : TRUSTED_NOTE

type SendResolverPorts = Pick<Ports, 'sessionStore' | 'projectStore' | 'projectLinks' | 'chatStore' | 'usage' | 'answeredQuestions'>

export interface SendResolverDeps {
  ports: SendResolverPorts
  messaging: MessagingBroker
  host: TurnHost
  emit: (event: AgentEvent) => void
  queue: UnifiedQueue
  loop: PeerLoopGuard
  bumpInbox: (targetId: string, fromId: string) => void
  inject: (targetId: string, message: InjectedMessage) => void
  reportSend: (parentId: string, row: ChildReportRow, inTurn: boolean) => { queued: boolean }
  steerIn: (targetId: string, message: Omit<QueuedMessage, 'seq'>) => Promise<CarryResult>
}

export class SendResolver {
  public constructor(private readonly deps: SendResolverDeps) {}

  private reachableSessions(from: Session): Session[] {
    const scope = messagingProjectScope(
      this.deps.ports.projectLinks?.listLinks() ?? [],
      from.projectId
    )
    return this.deps.ports.sessionStore
      .listSessions()
      .filter((s) => scope.has(s.projectId) && s.id !== from.id && !s.archived)
  }

  private find(from: Session, target: string): { picked?: Session | undefined; pinned?: Session | undefined; candidates: Session[] } {
    const candidates = this.reachableSessions(from)
    const hint = this.deps.host.turnTargetHint(from.id)
    const pinned = hint ? candidates.find((s) => s.id === hint) : undefined
    return { picked: pickTarget(target, candidates, pinned), pinned, candidates }
  }

  public listSessionsForAgent(fromSessionId: string, query?: string): AgentSessionRow[] {
    const from = this.deps.ports.sessionStore.getSession(fromSessionId)
    if (!from) return []
    const q = (query ?? '').trim().toLowerCase()
    return this.reachableSessions(from)
      .filter((s) => !q || s.title.toLowerCase().includes(q))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
      .slice(0, 10)
      .map((s) => ({ id: s.id, title: s.title, lastActive: s.lastActiveAt }))
  }

  private toCandidate(s: Session): MsgCandidate {
    return {
      id: s.id,
      title: s.title,
      project: this.deps.ports.projectStore.getProject(s.projectId)?.name ?? '',
      lastActive: s.lastActiveAt,
      presence: this.deps.host.isMidTurn(s.id)
        ? 'running'
        : this.deps.host.hasOpenGate(s.id)
          ? 'waiting'
          : 'idle'
    }
  }

  public async sendMessage(
    fromSessionId: string,
    target: string,
    body: string,
    options: PeerSendOptions = {}
  ): Promise<string> {
    const { signal } = options
    if (signal?.aborted) return SEND_ABORTED
    const from = this.deps.ports.sessionStore.getSession(fromSessionId)
    if (!from) return 'Error: unknown sending session.'
    const title = messageTitle(options.title)
    const { needsResponse } = options

    const { picked, pinned, candidates } = this.find(from, target)
    const { offered, unmatched } = offeredFor(target, candidates)
    const targetId =
      picked?.id ??
      (await this.deps.messaging.askDisambiguation(
        fromSessionId,
        target,
        offered.map((c) => this.toCandidate(c)),
        { signal, unmatched }
      ))
    if (!targetId) return 'Cancelled: no target session selected.'

    if (targetId === fromSessionId) return 'Cannot message yourself.'

    const targetSession = this.deps.ports.sessionStore.getSession(targetId)
    if (!targetSession || targetSession.archived) {
      const goneName = candidates.find((c) => c.id === targetId)?.title ?? target
      this.deps.emit({ type: 'message.blocked', sessionId: fromSessionId, targetTitle: goneName, body })
      return 'Failed: that session was archived or deleted — nothing was sent.'
    }

    const mentioned = pinned && pinned.id !== targetId ? pinned.title : undefined
    const delivery = options.delivery ?? (familyRelation(from, targetSession) === 'child' ? 'steer' : 'queue')
    const verdict = await this.confirmSend(from, targetSession, { body, title, needsResponse, mentioned, delivery }, signal)
    const send = { from, target: targetSession, body, title, needsResponse, delivery }
    if (verdict.held) {
      const heldId = randomUUID()
      void verdict.held.then(async (later) => {
        if (later.ok) await this.complete({ ...send, heldId }, later.editedBody, false)
      })
      return sendHeld(heldId)
    }
    if (!verdict.ok) return 'Send cancelled by the user.'
    return this.complete(send, verdict.editedBody, verdict.auto)
  }

  private async complete(send: ConfirmedSend, editedBody: string | undefined, auto: boolean): Promise<string> {
    const { from, target } = send
    const outBody = editedBody ?? send.body
    const titled = send.title ? { title: send.title } : {}
    const reply = send.needsResponse !== undefined ? { needsResponse: send.needsResponse } : {}
    const project = this.deps.ports.projectStore.getProject(from.projectId)

    this.deps.ports.chatStore.appendMessage(from.id, target.id, { fromTitle: from.title, text: outBody, ...titled })

    const relation = familyRelation(from, target)
    if (relation === 'parent') return this.reportToParent(send, outBody, auto)
    const msg: Omit<QueuedMessage, 'seq'> = {
      from: { title: from.title, project: project?.name ?? '' },
      fromId: from.id,
      sendId: send.heldId ?? randomUUID(),
      text: outBody,
      ...titled,
      ...reply,
      hopsSinceUser: this.deps.loop.outboundHops(from.id)
    }
    this.deps.bumpInbox(target.id, from.id)
    const outcome = await this.deliver(target, msg, send.delivery)
    this.announce(send, msg.sendId, outcome, skipMark(auto, relation))
    return outcomeSaid(outcome, target.title, this.deps.queue.isPaused(target.id)) + skipNote(auto, relation)
  }

  private announce({ from, target, title, heldId }: ConfirmedSend, sendId: string, outcome: SendOutcome, skipped: ReturnType<typeof skipMark>): void {
    const { usage, sessionStore, answeredQuestions } = this.deps.ports
    usage?.count('message.sent')
    const agentSessionId = heldId && sessionStore.getSession(from.id)?.agentSessionId
    if (agentSessionId) answeredQuestions?.record(agentSessionId, { sendId, outcome, at: Date.now() })
    this.deps.emit({
      type: 'message.sent',
      sessionId: from.id,
      targetTitle: target.title,
      outcome,
      sendId,
      ...(title && { title }),
      ...skipped,
      ...(heldId && { late: true })
    })
  }

  private reportToParent(send: ConfirmedSend, body: string, auto: boolean): string {
    const { from, target, title, needsResponse } = send
    const row: ChildReportRow = {
      childId: from.id,
      title: startTitle(from.title, 0),
      engine: sessionEngine(from),
      outcome: { kind: 'finished' },
      gist: body,
      sent: { ...(title && { subject: title }), ...(needsResponse && { needsResponse: true as const }) }
    }
    const { queued } = this.deps.reportSend(target.id, row, this.deps.host.isMidTurn(from.id))
    const outcome = queued ? this.waiting(target.id, 'queue') : 'started'
    this.announce(send, send.heldId ?? randomUUID(), outcome, skipMark(auto, 'parent'))
    const said = queued ? outcomeSaid(outcome, target.title, this.deps.queue.isPaused(target.id)) : `Delivered to "${target.title}".`
    return said + skipNote(auto, 'parent')
  }

  private async deliver(target: Session, msg: Omit<QueuedMessage, 'seq'>, delivery: SendDelivery): Promise<SendOutcome> {
    const tag = `[${target.id.slice(0, 8)}] inbound message`
    if (delivery === 'steer' && this.steerable(target.id)) {
      const carried = await this.deps.steerIn(target.id, msg)
      dlog.debug(`${tag} steer → ${carried}`)
      return carried === 'queued' ? this.waiting(target.id, delivery) : carried
    }
    if (!this.busy(target.id)) {
      dlog.debug(`${tag} delivered now`)
      this.deps.inject(target.id, msg)
      return 'started'
    }
    this.deps.queue.enqueueInbound(target.id, this.deps.host.isStopped(target.id) ? { ...msg, held: true } : msg)
    const outcome = this.waiting(target.id, delivery)
    dlog.debug(`${tag} ${outcome}`)
    return outcome
  }

  private waiting(targetId: string, delivery: SendDelivery): SendOutcome {
    const { host, queue } = this.deps
    if (queue.isPaused(targetId)) return 'queued'
    if (host.isStopped(targetId)) return 'held'
    return delivery === 'steer' && host.isMidTurn(targetId) && !liveSteering(host, targetId) ? 'cantSteer' : 'queued'
  }

  private busy(targetId: string): boolean {
    const { host, queue } = this.deps
    return host.isMidTurn(targetId) || host.isStopped(targetId) || queue.isPaused(targetId) || host.hasOpenGate(targetId)
  }

  private steerable(targetId: string): boolean {
    return !!liveSteering(this.deps.host, targetId) && !this.deps.queue.isPaused(targetId)
  }

  private checkIn(from: Session, target: Session, family: boolean): SendCheckIn | undefined {
    const checkIn = this.deps.loop.checkIn(from.id, target.id)
    return checkIn?.reason === 'loop' && family && this.deps.host.isBypass(from.id) ? undefined : checkIn
  }

  private async confirmSend(
    from: Session,
    target: Session,
    draft: Pick<SendDraft, 'body' | 'title' | 'needsResponse' | 'mentioned' | 'delivery'>,
    signal: AbortSignal | undefined
  ): Promise<ConfirmVerdict & { auto: boolean }> {
    const family = !!familyRelation(from, target)
    const trusted = family || this.deps.host.isSendTrusted(from.id, target.id, target.projectId === from.projectId)
    const checkIn = trusted ? this.checkIn(from, target, family) : undefined
    const tag = `[${from.id.slice(0, 8)}] → [${target.id.slice(0, 8)}]`
    if (trusted && !checkIn && !draft.mentioned) {
      this.deps.loop.recordSend(from.id, target.id)
      dlog.info(`${tag} send ok (confirm skipped:${family ? 'family' : 'trusted'})`)
      return { ok: true, auto: true }
    }
    const projectName = this.deps.ports.projectStore.getProject(target.projectId)?.name ?? ''
    const card = { targetTitle: target.title, projectId: target.projectId, projectName, ...draft, checkIn }
    const approved = (verdict: ConfirmVerdict): ConfirmVerdict => {
      if (!verdict.ok) return verdict
      this.deps.loop.onSendApproved(from.id)
      this.deps.loop.recordSend(from.id, target.id)
      dlog.info(
        `${tag} send ok (confirm approved${checkIn ? `:check-in-${checkIn.reason}` : ''}${draft.mentioned ? ':off-mention' : ''}${verdict.editedBody ? ':edited' : ''})`
      )
      return verdict
    }
    const verdict = await this.deps.messaging.askConfirm(from.id, target.id, card, signal)
    if (verdict.held) return { ...verdict, held: verdict.held.then(approved), auto: false }
    return { ...approved(verdict), auto: false }
  }
}
