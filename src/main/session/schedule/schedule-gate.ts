// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { AgentEvent, ScheduleAnswer, ScheduleProposal } from '@shared/protocol'
import type { StatusFacts } from '../status/status-authority'
import { PendingGate, type GateDeadlines } from '../gates/pending-gate'

export type ScheduleVerdict = ScheduleAnswer | { answer: 'expired' } | { answer: 'cancelled' }

export const SCHEDULE_ASK = 'schedule a task'

const CANCELLED: ScheduleVerdict = { answer: 'cancelled' }
const EXPIRED: ScheduleVerdict = { answer: 'expired' }

export class ScheduleGate {
  private readonly gate: PendingGate<ScheduleVerdict>

  public constructor(
    private readonly emit: (event: AgentEvent) => void,
    private readonly status: Pick<StatusFacts, 'gateOpened' | 'gateSettled'>,
    deadlines?: GateDeadlines
  ) {
    this.gate = new PendingGate<ScheduleVerdict>(emit, CANCELLED, {
      deadlines,
      expired: EXPIRED,
      onExpire: (p, requestId) => this.status.gateSettled(p.sessionId, requestId)
    })
  }

  public open(sessionId: string, proposal: ScheduleProposal, signal?: AbortSignal): Promise<ScheduleVerdict> {
    if (signal?.aborted) return Promise.resolve(CANCELLED)
    const requestId = randomUUID()
    return new Promise((resolve) => {
      if (!this.gate.register(requestId, { resolve, sessionId, meta: undefined })) return
      this.emit({ type: 'schedule.proposed', sessionId, requestId, proposal })
      this.status.gateOpened(sessionId, requestId, 'schedule', SCHEDULE_ASK)
      if (signal) this.gate.dismissOnAbort(signal, requestId, CANCELLED, (p) => this.status.gateSettled(p.sessionId, requestId))
    })
  }

  public answer(requestId: string, answer: ScheduleAnswer): string | undefined {
    const p = this.gate.take(requestId)
    if (!p) return undefined
    this.status.gateSettled(p.sessionId, requestId)
    this.emit({ type: 'schedule.decided', sessionId: p.sessionId, requestId })
    this.emit(closed(p.sessionId, requestId, answer))
    p.resolve(answer)
    return p.sessionId
  }

  public has(sessionId: string): boolean {
    return this.gate.has(sessionId)
  }

  public cancel(sessionId: string): void {
    this.gate.cancel(sessionId, (_p, requestId) => this.status.gateSettled(sessionId, requestId))
  }
}

function closed(sessionId: string, requestId: string, { answer }: ScheduleAnswer): AgentEvent {
  if (answer === 'edit') return { type: 'gate.cancelled', sessionId, requestId }
  return { type: 'gate.answered', sessionId, requestId, answer: { kind: 'permission', decision: answer === 'approve' ? 'allow-once' : 'deny' } }
}
