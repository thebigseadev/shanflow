// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, ModelId } from '@shared/protocol'
import { TurnChangeSet } from '../changes/turn-change-set'
import type { TurnEnd } from '../ports'
import { failureNotice, type AgyTurnEnd } from './errors'
import type { AgyNormalizer } from './normalize'
import type { AgyTurnRecord } from './turn-record'
import { spendOf } from './turn-records'
import type { Usage } from './step-types'

export interface TerminalCtx {
  sessionId: string
  turnId: string
  anchor: string
  promptSent: boolean
  workPrompt?: string | undefined
  model: ModelId
  durationMs: number
  usage: Usage | null
  contextTokens: number | undefined
  contextWindow: number
  autoCompactAt: number
  sessionTokens: number
}

export class TurnChanges extends TurnChangeSet {
  public observe(e: AgentEvent): void {
    if (e.type === 'diff.ready') this.add(e.change)
  }
}

export function terminalEvents(end: AgyTurnEnd, ctx: TerminalCtx): AgentEvent[] {
  const { sessionId, turnId, anchor } = ctx
  const checkpoint = { checkpointUuid: anchor }
  const unsaved = ctx.promptSent ? {} : { unsaved: true as const }
  const terminal: AgentEvent =
    end.end === 'completed'
      ? { type: 'turn.completed', sessionId, turnId, ...checkpoint }
      : end.end === 'interrupted'
        ? { type: 'turn.interrupted', sessionId, turnId, ...checkpoint, ...unsaved }
        : {
            type: 'turn.error',
            sessionId,
            turnId,
            message: end.copy.message,
            failure: end.copy.failure,
            authReason: end.copy.authReason,
            itemId: `${anchor}:error`,
            ...checkpoint,
            ...unsaved,
            ...(end.copy.planLimit ? { planLimit: true as const } : {})
          }
  const { tokens } = spendOf(ctx.usage)
  return [
    terminal,
    {
      type: 'usage',
      sessionId,
      ...(ctx.contextTokens !== undefined ? { contextTokens: ctx.contextTokens } : {}),
      contextWindow: ctx.contextWindow,
      autoCompactAt: ctx.autoCompactAt,
      tokens: ctx.sessionTokens
    },
    { type: 'turn.work', sessionId, turnId, promptId: ctx.workPrompt ?? anchor, work: { durationMs: ctx.durationMs, tokens, model: ctx.model } }
  ]
}

export function turnEndOf(end: AgyTurnEnd): TurnEnd {
  return end.end === 'completed' || end.end === 'interrupted' ? { end: end.end } : { end: end.end, message: end.copy.message, authReason: end.copy.authReason }
}

export interface RecordCtx extends TerminalCtx {
  at: number
  fast: boolean
  normalizer: AgyNormalizer
  compactionSummary: string | undefined
}

export function turnRecord(end: AgyTurnEnd, ctx: RecordCtx): AgyTurnRecord {
  const stepItemId = ctx.normalizer.compactionItemId
  const { tokens, spend } = spendOf(ctx.usage)
  const failed = end.end === 'failed' || end.end === 'planLimit' ? { failure: failureNotice(end.copy) } : {}
  return {
    turnId: ctx.turnId,
    anchor: ctx.anchor,
    kind: 'turn',
    at: ctx.at,
    sessionId: ctx.sessionId,
    end: end.end,
    durationMs: ctx.durationMs,
    model: ctx.model,
    serviceTier: ctx.fast ? 'priority' : 'standard',
    tokens,
    spend,
    ...(ctx.contextTokens !== undefined ? { contextTokens: ctx.contextTokens, contextWindow: ctx.contextWindow } : {}),
    ...failed,
    ...(stepItemId ? { compaction: { stepItemId, summary: ctx.compactionSummary ?? '', initiator: 'auto-window' as const } } : {})
  }
}
