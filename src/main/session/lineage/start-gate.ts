// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { AgentEvent, StartAnswer, StartProposal, StartRecord } from '@shared/protocol'
import { startAsk } from '@shared/nesting'
import type { StatusFacts } from '../status/status-authority'
import { PendingGate, type GateExpiry } from '../gates/pending-gate'

export type StartDecide = (answer: StartAnswer) => Promise<StartRecord>

interface StartMeta {
  firstTitle: string
  indices: ReadonlySet<number>
  decided: Set<number>
  deciding: Set<number>
  decide: StartDecide
}

export class StartGateBroker {
  private readonly gate: PendingGate<boolean, StartMeta>

  public constructor(
    private readonly emit: (e: AgentEvent) => void,
    private readonly status: Pick<StatusFacts, 'gateOpened' | 'gateSettled'>,
    expiry?: GateExpiry
  ) {
    this.gate = new PendingGate<boolean, StartMeta>(emit, false, {
      deadlines: expiry?.deadlines,
      onExpire: (p, requestId, immediate) => {
        this.status.gateSettled(p.sessionId, requestId)
        expiry?.noteExpired(p.sessionId, 'start', p.meta.firstTitle, immediate)
      }
    })
  }

  public open(parentId: string, tasks: StartProposal[], decide: StartDecide, signal?: AbortSignal): Promise<boolean> {
    if (signal?.aborted) return Promise.resolve(false)
    const requestId = randomUUID()
    return new Promise((resolve) => {
      const firstTitle = tasks[0]?.title ?? ''
      const meta: StartMeta = { firstTitle, indices: new Set(tasks.map((t) => t.index)), decided: new Set(), deciding: new Set(), decide }
      if (!this.gate.register(requestId, { resolve, sessionId: parentId, meta })) return
      this.emit({ type: 'start.proposed', sessionId: parentId, requestId, tasks })
      this.status.gateOpened(parentId, requestId, 'start-session', startAsk(tasks.length))
      if (signal) this.gate.dismissOnAbort(signal, requestId, false, (p) => this.status.gateSettled(p.sessionId, requestId))
    })
  }

  public async answer(requestId: string, answers: StartAnswer[]): Promise<{ sessionId: string } | undefined> {
    const meta = this.gate.metaOf(requestId)
    const sessionId = this.gate.sessionOf(requestId)
    if (!meta || !sessionId) return undefined
    const claimed = answers.filter((a) => this.claim(meta, a.index))
    for (const answer of claimed) {
      if (!this.gate.metaOf(requestId)) break
      const record = await meta.decide(answer)
      meta.deciding.delete(answer.index)
      meta.decided.add(answer.index)
      this.emit({ type: 'start.decided', sessionId, requestId, record })
    }
    if (meta.decided.size < meta.indices.size) return undefined
    const entry = this.gate.take(requestId)
    if (!entry) return undefined
    this.status.gateSettled(sessionId, requestId)
    entry.resolve(true)
    const decision = claimed.every((a) => a.choice === 'decline') ? 'deny' : 'allow-once'
    this.emit({ type: 'gate.answered', sessionId, requestId, answer: { kind: 'permission', decision } })
    return { sessionId }
  }

  public has(sessionId: string): boolean {
    return this.gate.has(sessionId)
  }

  public cancel(sessionId: string): void {
    this.gate.cancel(sessionId, (_p, requestId) => this.status.gateSettled(sessionId, requestId))
  }

  private claim(meta: StartMeta, index: number): boolean {
    if (!meta.indices.has(index) || meta.decided.has(index) || meta.deciding.has(index)) return false
    meta.deciding.add(index)
    return true
  }
}
