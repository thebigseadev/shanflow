// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, ChildOutcome, HistoryPage, KeyTrouble } from '@shared/protocol'
import { sessionEngine } from '@shared/codex'
import type { HistoryReadOpts, SessionStore } from '../../ports'
import type { TurnFacts as RunFacts } from '../../schedule/schedule-types'
import { logger } from '../../platform/logger'
import { capGist, reportGist } from '../lineage/report-gist'
import type { TurnOutcomeTracker } from '../lineage/turn-outcome-tracker'
import type { TurnFacts } from '../turn/turn-ends'
import type { TurnEvents } from '../turn/turn-events'
import type { ScheduleCoreRef } from './schedule-core'

const log = logger('run-reporter')

export interface RunReporterDeps {
  sessions: Pick<SessionStore, 'getSession'>
  outcomes: Pick<TurnOutcomeTracker, 'outcome'>
  gist: (sessionId: string) => Promise<string>
  core: ScheduleCoreRef
}

export function subscribeRunReporter(events: TurnEvents, deps: RunReporterDeps): void {
  events.on('turnEnded', (id, facts, { compact }) => {
    if (compact) {
      deps.core.current?.sessionIdle(id)
      return
    }
    report(id, facts, deps).catch((e: unknown) =>
      log.warn(`[${id.slice(0, 8)}] run report failed: ${e instanceof Error ? e.message : String(e)}`)
    )
  })
}

export function turnGist(
  history: (sessionId: string, opts: HistoryReadOpts) => Promise<HistoryPage>
): (sessionId: string) => Promise<string> {
  return (sessionId) => {
    const endedAt = Date.now()
    return history(sessionId, { tail: true }).then((page) => reportGist(page, endedAt, ''))
  }
}

async function report(sessionId: string, facts: TurnFacts, deps: RunReporterDeps): Promise<void> {
  const core = deps.core.current
  const session = deps.sessions.getSession(sessionId)
  if (!core || !session) return
  const runs = core.runningIn(sessionId)
  const gist = !facts.empty && runs.length ? deps.gist(sessionId).catch(() => '') : undefined
  const outcome: ChildOutcome = facts.empty
    ? { kind: 'stopped' }
    : await deps.outcomes.outcome(session, facts).catch((): ChildOutcome => (facts.walled ? { kind: 'limit' } : { kind: 'failed' }))
  const engine = sessionEngine(session)
  core.turnEnded(sessionId, { ...runOutcome(outcome, engine, facts), engine, runs, gist: (await gist) || undefined })
}

function keyTrouble(engine: AgentEngine, reason: TurnFacts['authReason']): KeyTrouble | undefined {
  return engine === 'claude' && (reason === 'rejected' || reason === 'no-key') ? reason : undefined
}

function runOutcome(outcome: ChildOutcome, engine: AgentEngine, facts: TurnFacts): Pick<RunFacts, 'outcome' | 'why'> {
  switch (outcome.kind) {
    case 'finished':
      return { outcome: 'done' }
    case 'stopped':
      return { outcome: 'stopped' }
    case 'limit':
      return { outcome: 'failed', why: { kind: 'usage-limit', engine, resetsAt: outcome.resetsAt } }
    case 'signed-out': {
      const reason = outcome.reason ?? keyTrouble(engine, facts.authReason)
      return { outcome: 'failed', why: { kind: 'signed-out', engine, ...(reason && { reason }) } }
    }
    case 'failed':
      return { outcome: 'failed', why: { kind: 'error', message: capGist(facts.error ?? '') } }
  }
}
