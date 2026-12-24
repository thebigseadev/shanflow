// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { AgentEvent, MsgCandidate, ProjectId, SendCheckIn, SendDelivery } from '@shared/protocol'
import { SEND_ASK } from '@shared/nesting'
import type { StatusFacts } from '../status/status-authority'
import { logger } from '../../platform/logger'
import { PendingGate, type GateExpiry, type PendingGateOptions } from '../gates/pending-gate'
import { HeldCards, type HeldCard, type Release } from '../gates/held-cards'

const mlog = logger('messaging')

export interface ConfirmVerdict {
  ok: boolean
  editedBody?: string | undefined
  held?: Promise<ConfirmVerdict> | undefined
}

interface ConfirmMeta {
  targetId: string
  targetTitle: string
}

interface HeldConfirm {
  targetId: string
  settle: (verdict: ConfirmVerdict) => void
}

function deferredVerdict(targetId: string): Release<ConfirmVerdict, HeldConfirm> {
  let settle: HeldConfirm['settle'] = () => {}
  const later = new Promise<ConfirmVerdict>((resolve) => (settle = resolve))
  return { meta: { targetId, settle }, answer: { ok: false, held: later } }
}

export interface SendDraft {
  targetTitle: string
  projectId: ProjectId
  projectName: string
  body: string
  title?: string | undefined
  needsResponse?: boolean | undefined
  checkIn?: SendCheckIn | undefined
  mentioned?: string | undefined
  delivery: SendDelivery
}

export class MessagingBroker {
  private disamb: PendingGate<string | null, string>
  private confirm: PendingGate<ConfirmVerdict, ConfirmMeta>
  private readonly held: HeldCards<HeldConfirm>

  public constructor(
    private emit: (event: AgentEvent) => void,
    private status: Pick<StatusFacts, 'gateOpened' | 'gateSettled'>,
    expiry?: GateExpiry
  ) {
    this.disamb = new PendingGate(emit, null, this.expires<string | null, string>(expiry, (query) => query))
    this.confirm = new PendingGate(emit, { ok: false }, this.expires<ConfirmVerdict, ConfirmMeta>(expiry, (m) => m.targetTitle))
    this.held = new HeldCards(emit, status, (h) => h.settle({ ok: false }))
  }

  private expires<T, M>(expiry: GateExpiry | undefined, target: (meta: M) => string): PendingGateOptions<T, M> {
    return {
      deadlines: expiry?.deadlines,
      onExpire: (p, requestId, immediate) => {
        this.status.gateSettled(p.sessionId, requestId)
        expiry?.noteExpired(p.sessionId, 'send', target(p.meta), immediate)
      }
    }
  }

  public askDisambiguation(
    sessionId: string,
    query: string,
    candidates: MsgCandidate[],
    { signal, unmatched = false }: { signal?: AbortSignal | undefined; unmatched?: boolean } = {}
  ): Promise<string | null> {
    if (signal?.aborted) return Promise.resolve(null)
    const requestId = randomUUID()
    return new Promise((resolve) => {
      if (!this.disamb.register(requestId, { resolve, sessionId, meta: query })) return
      this.emit({ type: 'message.disambiguate', sessionId, requestId, query, candidates, ...(unmatched ? { unmatched } : {}) })
      this.status.gateOpened(sessionId, requestId, 'msg-disambiguate', SEND_ASK)
      this.dismissOnAbort(this.disamb, signal, requestId, null)
    })
  }

  public answerDisambiguation(requestId: string, targetSessionId: string | null): string | undefined {
    const p = this.disamb.take(requestId)
    if (!p) return undefined
    this.status.gateSettled(p.sessionId, requestId)
    p.resolve(targetSessionId)
    this.told(p.sessionId, requestId, targetSessionId !== null)
    return p.sessionId
  }

  public askConfirm(sessionId: string, targetId: string, draft: SendDraft, signal?: AbortSignal): Promise<ConfirmVerdict> {
    if (signal?.aborted) return Promise.resolve({ ok: false })
    const requestId = randomUUID()
    const { targetTitle, projectId, projectName, body, title, needsResponse, checkIn, mentioned, delivery } = draft
    mlog.info(`[${sessionId.slice(0, 8)}] send-confirm →`, targetTitle, projectName)
    return new Promise((resolve) => {
      if (!this.confirm.register(requestId, { resolve, sessionId, meta: { targetId, targetTitle } })) return
      this.emit({
        type: 'message.confirm',
        sessionId,
        requestId,
        targetTitle,
        projectId,
        projectName,
        body,
        ...(title ? { title } : {}),
        ...(needsResponse !== undefined ? { needsResponse } : {}),
        ...(checkIn ? { checkIn } : {}),
        ...(mentioned ? { mentioned } : {}),
        delivery
      })
      this.status.gateOpened(sessionId, requestId, 'msg-confirm', SEND_ASK)
      this.dismissOnAbort(this.confirm, signal, requestId, { ok: false })
    })
  }

  private dismissOnAbort<T, M>(
    gate: PendingGate<T, M>,
    signal: AbortSignal | undefined,
    requestId: string,
    value: T
  ): void {
    if (!signal) return
    gate.dismissOnAbort(signal, requestId, value, (p) => this.status.gateSettled(p.sessionId, requestId))
  }

  public answerConfirm(
    requestId: string,
    ok: boolean,
    editedBody?: string
  ): { sessionId: string; targetId: string } | null {
    const p = this.confirm.take(requestId)
    const card: HeldCard<HeldConfirm> | undefined = p
      ? { sessionId: p.sessionId, meta: { targetId: p.meta.targetId, settle: p.resolve } }
      : this.held.take(requestId)
    if (!card) return null
    const { sessionId, meta } = card
    mlog.info(`[${sessionId.slice(0, 8)}] ${p ? '' : 'held '}send-confirm ${ok ? 'approved' : 'declined'}${editedBody ? ' (edited)' : ''}`)
    if (p) this.status.gateSettled(sessionId, requestId)
    meta.settle({ ok, editedBody })
    this.told(sessionId, requestId, ok)
    return { sessionId, targetId: meta.targetId }
  }

  private told(sessionId: string, requestId: string, ok: boolean): void {
    this.emit({ type: 'gate.answered', sessionId, requestId, answer: { kind: 'permission', decision: ok ? 'allow-once' : 'deny' } })
  }

  public holdConfirms(sessionId: string): boolean {
    const held = this.held.hold(this.confirm, sessionId, (meta) => deferredVerdict(meta.targetId))
    if (held) mlog.info(`[${sessionId.slice(0, 8)}] send-confirm held (${held}) — card stays open`)
    return held > 0
  }

  public hasHeld(sessionId: string): boolean {
    return this.held.has(sessionId)
  }

  public dropHeld(sessionId: string): void {
    this.held.drop(sessionId)
  }

  public has(sessionId: string): boolean {
    return this.disamb.has(sessionId) || this.confirm.has(sessionId)
  }

  public cancel(sessionId: string): void {
    const settle = (_p: unknown, requestId: string): void => this.status.gateSettled(sessionId, requestId)
    this.disamb.cancel(sessionId, settle)
    this.confirm.cancel(sessionId, settle)
  }
}
