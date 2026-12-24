// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { Ports } from '../../ports'
import { logger } from '../../platform/logger'
import type { Lineage } from '../lineage/lineage-wiring'
import type { MessageHub } from '../messaging/messaging-delivery'
import type { SessionReads } from '../session-reads'
import type { TurnEngine } from '../turn/turn-engine'
import type { TurnEvents } from '../turn/turn-events'
import { LimitContinue } from './limit-continue'

const log = logger('limit-continue')

export interface LimitContinueDeps {
  ports: Pick<Ports, 'sessionStore' | 'settings' | 'providers'>
  engine: Pick<TurnEngine, 'sendPrompt' | 'isRunning'>
  messages: Pick<MessageHub, 'resumeAfterLimit'>
  lineage: Pick<Lineage, 'outcomes'>
  reads: Pick<SessionReads, 'getHistory'>
  emit: (event: AgentEvent) => void
}

export function wireLimitContinue(events: TurnEvents, deps: LimitContinueDeps): LimitContinue {
  const { ports, engine, messages } = deps
  const coordinator = new LimitContinue({
    sessions: ports.sessionStore,
    enabled: () => ports.settings.getSettings().autoContinueAtReset !== false,
    claudeOnKey: () => !!ports.providers?.hasKey('claude'),
    resetAt: async (session, facts) => {
      const outcome = await deps.lineage.outcomes.outcome(session, facts)
      return outcome.kind === 'limit' ? outcome.resetsAt : undefined
    },
    history: async (id) => (await deps.reads.getHistory(id, { tail: true })).items,
    isRunning: (id) => engine.isRunning(id),
    send: async (id, text, clientMsgId) => {
      await engine.sendPrompt(id, text, {}, { delivery: 'fresh', clientMsgId, auto: true, keepHeldCards: true })
      messages.resumeAfterLimit(id)
    },
    emit: deps.emit
  })
  events.on('turnEnded', (id, facts, { compact }) => {
    if (compact) return
    coordinator.onTurnEnded(id, facts).catch((e: unknown) => log.warn(`[${id.slice(0, 8)}] limit wait failed: ${String(e)}`))
  })
  events.on('userPrompted', (id) => coordinator.drop(id))
  return coordinator
}
