// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { AgentEvent, ElicitationAnswer, McpElicitation } from '@shared/protocol'
import { formContent, formFields } from '@shared/mcp-elicitation-form'
import type { ExternalUrlOpener, McpElicitationRequest } from '../../ports'
import type { StatusFacts } from '../status/status-authority'
import { logger } from '../../platform/logger'
import { PendingGate, type GateExpiry } from './pending-gate'

const elog = logger('elicitation-broker')

const CANCEL: ElicitationAnswer = { action: 'cancel' }
const DECLINE: ElicitationAnswer = { action: 'decline' }

export class ElicitationBroker {
  private readonly gate: PendingGate<ElicitationAnswer, McpElicitation>

  public constructor(
    private readonly emit: (event: AgentEvent) => void,
    private readonly status: Pick<StatusFacts, 'gateOpened' | 'gateSettled'>,
    private readonly opener: ExternalUrlOpener | undefined,
    expiry?: GateExpiry
  ) {
    this.gate = new PendingGate<ElicitationAnswer, McpElicitation>(emit, CANCEL, {
      deadlines: expiry?.deadlines,
      onExpire: (p, requestId, immediate) => {
        this.status.gateSettled(p.sessionId, requestId)
        expiry?.noteExpired(p.sessionId, 'elicitation', p.meta.server, immediate)
      }
    })
  }

  public ask(sessionId: string, req: McpElicitationRequest, signal: AbortSignal): Promise<ElicitationAnswer> {
    const elicitation = card(req)
    if (!elicitation) {
      elog.warn(`[${sessionId.slice(0, 8)}] ${req.server}: a request the app can't show, declined`)
      return Promise.resolve(DECLINE)
    }
    if (signal.aborted) return Promise.resolve(CANCEL)
    const { requestId } = elicitation
    elog.info(`[${sessionId.slice(0, 8)}] ${req.server} asks for input (${req.mode})`)
    return new Promise((resolve) => {
      if (!this.gate.register(requestId, { resolve, sessionId, meta: elicitation })) return
      this.emit({ type: 'elicitation.asked', sessionId, elicitation })
      this.status.gateOpened(sessionId, requestId, 'elicitation')
      this.gate.dismissOnAbort(signal, requestId, CANCEL, () => this.status.gateSettled(sessionId, requestId))
    })
  }

  public async answer(requestId: string, answer: ElicitationAnswer): Promise<string | undefined> {
    const p = this.gate.take(requestId)
    if (!p) return undefined
    this.status.gateSettled(p.sessionId, requestId)
    const reply = await this.reply(p.meta, answer)
    elog.info(`[${p.sessionId.slice(0, 8)}] ${p.meta.server}: ${reply.action}`)
    p.resolve(reply)
    const decision = reply.action === 'accept' ? 'allow-once' : 'deny'
    this.emit({ type: 'gate.answered', sessionId: p.sessionId, requestId, answer: { kind: 'permission', decision } })
    return p.sessionId
  }

  public has(sessionId: string): boolean {
    return this.gate.has(sessionId)
  }

  public cancel(sessionId: string): void {
    this.gate.cancel(sessionId, (_p, requestId) => this.status.gateSettled(sessionId, requestId))
  }

  private async reply(e: McpElicitation, answer: ElicitationAnswer): Promise<ElicitationAnswer> {
    if (answer.action !== 'accept') return answer
    if (e.url) {
      if (!this.opener) return CANCEL
      return this.opener.open(e.url).then(
        () => ({ action: 'accept' }),
        () => CANCEL
      )
    }
    const content = formContent(e.fields ?? [], answer.content)
    return content ? { action: 'accept', content } : CANCEL
  }
}

function isWebPage(url: string | undefined): url is string {
  try {
    return !!url && ['http:', 'https:'].includes(new URL(url).protocol)
  } catch {
    return false
  }
}

function card(req: McpElicitationRequest): McpElicitation | null {
  const base = { requestId: randomUUID(), server: req.server, message: req.message, ...(req.title ? { title: req.title } : {}) }
  if (req.mode === 'url') return isWebPage(req.url) ? { ...base, url: req.url } : null
  const fields = formFields(req.schema)
  return fields ? { ...base, fields } : null
}
