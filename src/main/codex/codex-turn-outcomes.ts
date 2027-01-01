// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, AuthReason, FailureKind, ReplayedWork } from '@shared/protocol'
import type { TurnEnd, TurnStatusReporter } from '../ports'
import type { AccountGate } from './account'
import { authRejected } from './auth-facts'
import { cardsToSettle, interruptedCards } from './card-settlement'
import { terminalNotice } from './terminal-notice'
import type { LiveNormalizer } from './normalize'
import type { Turn } from './server/protocol/v2/Turn'

export interface OutcomeHost {
  readonly sessionId: string
  readonly turnId: string
  readonly normalizer: LiveNormalizer
  readonly status: TurnStatusReporter
  readonly account: AccountGate
  emit(e: AgentEvent): void
  onInterruptedPartial(itemId: string, text: string): void
}

interface TerminalCtx {
  sessionId: string
  turnId: string
  settle: string[]
  anchor: string | undefined
}

interface TerminalOutcome {
  events: AgentEvent[]
  end: TurnEnd
  signedOut: boolean
}

const anchored = (anchor: string | undefined): { checkpointUuid?: string } => (anchor === undefined ? {} : { checkpointUuid: anchor })

export class TurnOutcomes {
  private anchorId: string | undefined

  public constructor(private readonly host: OutcomeHost) {}

  public get anchor(): string | undefined {
    return this.anchorId
  }

  public anchorAt(codexTurnId: string): void {
    this.anchorId ??= codexTurnId
  }

  public turnEnded(turn: Turn, work: ReplayedWork | undefined): TurnEnd {
    const { sessionId, turnId, normalizer, status } = this.host
    if (turn.status === 'interrupted') normalizer.keepPartial(this.host.onInterruptedPartial)
    const settle = cardsToSettle(turn.status, normalizer)
    const outcome = terminalOutcome(turn, { sessionId, turnId, settle, anchor: this.anchorId })
    for (const e of outcome.events) this.host.emit(e)
    const promptId = normalizer.foldedPrompt ?? this.anchorId
    if (work && promptId !== undefined) this.host.emit({ type: 'turn.work', sessionId, turnId, work, promptId })
    if (outcome.signedOut) this.host.account.invalidate(true)
    if (outcome.end.end === 'completed' || outcome.end.end === 'interrupted') status.turnSettled('idle')
    return outcome.end
  }

  public completed(): void {
    this.host.emit({ type: 'turn.completed', sessionId: this.host.sessionId, turnId: this.host.turnId })
    this.host.status.turnSettled('idle')
  }

  public fail(message: string, failure: FailureKind = 'other', authReason?: AuthReason): TurnEnd {
    const { sessionId, turnId, normalizer } = this.host
    for (const e of interruptedCards(sessionId, cardsToSettle('failed', normalizer))) this.host.emit(e)
    this.host.emit({ type: 'turn.error', sessionId, turnId, message, failure, authReason, unsaved: true, ...anchored(this.anchorId) })
    return { end: 'failed', message, authReason }
  }
}

function errorCode(turn: Turn): string | undefined {
  const info = turn.error?.codexErrorInfo
  return typeof info === 'string' ? info : info ? Object.keys(info)[0] : undefined
}

function terminalOutcome(turn: Turn, ctx: TerminalCtx): TerminalOutcome {
  const { sessionId, turnId } = ctx
  const row = terminalNotice(turn)
  const base = { sessionId, turnId, ...anchored(ctx.anchor) }
  const events = interruptedCards(sessionId, ctx.settle)
  if (row?.notice.kind === 'failed') {
    const { kind: _kind, ...failure } = row.notice
    const terminal: AgentEvent = { type: 'turn.error', ...base, itemId: row.id, ...failure, codes: errorCode(turn) }
    return {
      events: [...events, terminal],
      end: { end: failure.planLimit ? 'planLimit' : 'failed', message: failure.message, authReason: failure.authReason },
      signedOut: authRejected(turn.error?.codexErrorInfo)
    }
  }
  const terminal: AgentEvent = row
    ? { type: 'turn.interrupted', ...base, itemId: row.id }
    : { type: 'turn.completed', ...base }
  return { events: [...events, terminal], end: { end: row ? 'interrupted' : 'completed' }, signedOut: false }
}
