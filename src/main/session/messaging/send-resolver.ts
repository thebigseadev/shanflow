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
import { familyRelation } from '@shared/nesting'
import type { PeerSendOptions, Ports } from '../../ports'
import type { ConfirmVerdict, MessagingBroker, SendDraft } from './messaging'
import { agentSessionList, type AgentSessionList } from './session-list'
import type { GuidelineNotes } from './guideline-notes'
import type { TurnHost } from './turn-host'
import { UnifiedQueue, type QueuedMessage } from './message-queue'
import type { PeerLoopGuard } from './peer-loop-guard'
import type { UnavailableCheck } from './engine-unavailable'
import type { Carried, InjectedMessage } from './message-delivery'
import { sentRow } from './report-message'
import { outcomeSaid, sendNotes } from './send-outcome'
import { offeredFor, pickTarget } from './target-match'
import { liveSteering } from '../turn/live-steering'
import { messageTitle } from '../../transcript'
import { sendHeld } from '../../message-card'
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
  byName: boolean
}

const skipMark = (auto: boolean, relation: FamilyRelation | undefined): { relation?: FamilyRelation; trusted?: true } =>
  !auto ? {} : relation ? { relation } : { trusted: true }

type SendResolverPorts = Pick<Ports, 'sessionStore' | 'projectStore' | 'projectLinks' | 'chatStore' | 'usage' | 'answeredQuestions'>

export interface SendResolverDeps {
  ports: SendResolverPorts
  messaging: MessagingBroker
  host: TurnHost
  emit: (event: AgentEvent) => void
  queue: UnifiedQueue
  loop: PeerLoopGuard
  guidelines: Pick<GuidelineNotes, 'afterSend'>
  bumpInbox: (targetId: string, fromId: string) => void
  unavailable: UnavailableCheck
  wake: (targetId: string, message: InjectedMessage, unavailable: string | undefined) => Carried
  reportSend: (parentId: string, row: ChildReportRow, inTurn: boolean, unavailable: string | undefined) => Carried
  steerIn: (targetId: string, message: Omit<QueuedMessage, 'seq'>) => Promise<Carried>
}

type Delivered = Pick<Carried, 'why'> & { outcome: SendOutcome | 'lost' }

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

  public sessionsFor(fromSessionId: string, query?: string): AgentSessionList {
    const { ports, host } = this.deps
    const from = ports.sessionStore.getSession(fromSessionId)
    if (!from) return { rows: [] }
    const getSession = (id: string): Session | undefined => ports.sessionStore.getSession(id)
    return agentSessionList({ from, reachable: this.reachableSessions(from), map: host.sessionMap?.(from.projectId), getSession, query })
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

    const targetSession = this.openSession(targetId)
    if (!targetSession) return this.blocked(from, candidates.find((c) => c.id === targetId)?.title ?? target, body)

    const mentioned = pinned && pinned.id !== targetId ? pinned.title : undefined
    const delivery = options.delivery ?? (familyRelation(from, targetSession) === 'child' ? 'steer' : 'queue')
    const verdict = await this.confirmSend(from, targetSession, { body, title, needsResponse, mentioned, delivery }, signal)
    const send = { from, target: targetSession, body, title, needsResponse, delivery, byName: target.trim() !== targetId }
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

  private openSession(id: string): Session | undefined {
    const session = this.deps.ports.sessionStore.getSession(id)
    return session?.archived ? undefined : session
  }

  private blocked(from: Session, targetTitle: string, body: string): string {
    this.deps.emit({ type: 'message.blocked', sessionId: from.id, targetTitle, body })
    return 'Failed: that session was archived or deleted — nothing was sent.'
  }

  private async complete(send: ConfirmedSend, editedBody: string | undefined, auto: boolean): Promise<string> {
    const { from, target } = send
    const outBody = editedBody ?? send.body
    const unavailable = await this.deps.unavailable(target.id)
    if (!this.openSession(target.id)) return this.blocked(from, target.title, outBody)
    const titled = send.title ? { title: send.title } : {}
    const reply = send.needsResponse !== undefined ? { needsResponse: send.needsResponse } : {}
    const project = this.deps.ports.projectStore.getProject(from.projectId)

    this.deps.ports.chatStore.appendMessage(from.id, target.id, { fromTitle: from.title, text: outBody, ...titled })

    const relation = familyRelation(from, target)
    if (relation === 'parent') return this.reportToParent(send, outBody, auto, unavailable)
    const msg: Omit<QueuedMessage, 'seq'> = {
      from: { id: from.id, title: from.title, project: project?.name ?? '' },
      fromId: from.id,
      sendId: send.heldId ?? randomUUID(),
      text: outBody,
      ...titled,
      ...reply,
      hopsSinceUser: this.deps.loop.outboundHops(from.id)
    }
    this.deps.bumpInbox(target.id, from.id)
    const { outcome, why } = await this.deliver(target, msg, send.delivery, unavailable)
    if (outcome === 'lost') return this.blocked(from, target.title, outBody)
    this.announce(send, msg.sendId, outcome, skipMark(auto, relation))
    const guidelines = send.heldId ? '' : this.deps.guidelines.afterSend(from, target)
    return outcomeSaid(outcome, target.title, this.deps.queue.isPaused(target.id), why) + sendNotes(send, auto, relation) + guidelines
  }

  private announce({ from, target, title, heldId }: ConfirmedSend, sendId: string, outcome: SendOutcome, skipped: ReturnType<typeof skipMark>): void {
    const { usage, sessionStore, answeredQuestions } = this.deps.ports
    usage?.count('message.sent')
    const agentSessionId = heldId && sessionStore.getSession(from.id)?.agentSessionId
    if (agentSessionId) answeredQuestions?.record(agentSessionId, { sendId, targetId: target.id, targetTitle: target.title, outcome, at: Date.now() })
    this.deps.emit({
      type: 'message.sent',
      sessionId: from.id,
      targetId: target.id,
      targetTitle: target.title,
      outcome,
      sendId,
      ...(title && { title }),
      ...skipped,
      ...(heldId && { late: true })
    })
  }

  private reportToParent(send: ConfirmedSend, body: string, auto: boolean, unavailable: string | undefined): string {
    const { from, target } = send
    const { as, why } = this.deps.reportSend(target.id, sentRow(from, body, send), this.deps.host.isMidTurn(from.id), unavailable)
    const queued = as === 'queued'
    const outcome = queued ? this.waiting(target.id, 'queue') : 'started'
    this.announce(send, send.heldId ?? randomUUID(), outcome, skipMark(auto, 'parent'))
    const said = queued ? outcomeSaid(outcome, target.title, this.deps.queue.isPaused(target.id), why) : `Delivered to "${target.title}".`
    return said + sendNotes(send, auto, 'parent')
  }

  private async deliver(target: Session, msg: Omit<QueuedMessage, 'seq'>, delivery: SendDelivery, unavailable: string | undefined): Promise<Delivered> {
    const tag = `[${target.id.slice(0, 8)}] inbound message`
    if (delivery === 'steer' && this.steerable(target.id)) {
      const { as, why } = await this.deps.steerIn(target.id, msg)
      dlog.debug(`${tag} steer → ${as}`)
      return { outcome: as === 'queued' ? this.waiting(target.id, delivery) : as, why }
    }
    if (!this.busy(target.id)) {
      const { as, why } = this.deps.wake(target.id, msg, unavailable)
      dlog.debug(`${tag} idle → ${as}`)
      return { outcome: as, why }
    }
    this.deps.queue.enqueueInbound(target.id, this.deps.host.isStopped(target.id) ? { ...msg, held: true } : msg)
    const outcome = this.waiting(target.id, delivery)
    dlog.debug(`${tag} ${outcome}`)
    return { outcome, why: unavailable }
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
