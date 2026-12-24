// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InputQueue } from '../../input-queue'
import { logger } from '../../platform/logger'
import { claudeAuthReason, claudeFailure } from '../../transcript'
import type { PushPromptParams, StartTurnParams } from '../types'
import { recordTurnError } from './turn-records'
import type { AbortReason } from './stop-surface'
import type { GenerationTracker } from './generations'
import type { BackgroundTaskTracker } from './background-tasks'
import type { ChangePointTracker } from './checkpoints'
import type { ActionTracker } from './actions'

const tlog = logger('agent/turn')

export type TurnOutcome = {
  needsContinue: boolean
  compacted: boolean
  carry?: PushPromptParams[] | undefined
  deliberatelyEnded?: boolean
}

export interface OutcomeDeps {
  sessionId: string
  emit: StartTurnParams['emit']
  status: StartTurnParams['status']
  abort: AbortController
  input: Pick<InputQueue<unknown>, 'close'>
  bgTasks: BackgroundTaskTracker
  generations: GenerationTracker
  checkpoints: Pick<ChangePointTracker, 'flushAborted'>
  actions: Pick<ActionTracker, 'clear' | 'openIds'>
  stderrTail: () => string
  sawInit: () => boolean
  announceInterrupted: () => void
}

export function runOutcome(generations: GenerationTracker): TurnOutcome {
  return {
    needsContinue: generations.pendingContinue,
    compacted: generations.lastCompacted,
    carry: generations.pendingCarry
  }
}

export function handleAbort(host: OutcomeDeps): TurnOutcome {
  const reason: AbortReason = host.abort.signal.reason
  tlog.info(`[${host.sessionId.slice(0, 8)}] turn aborted (${reason})`)
  if (reason === 'stopped') host.announceInterrupted()
  host.checkpoints.flushAborted()
  host.bgTasks.settle(host.emit, host.sessionId, Date.now())
  closeOpenRows(host)
  if (reason === 'stopped') host.status.turnSettled('idle')
  return { needsContinue: false, compacted: host.generations.compacted, deliberatelyEnded: true }
}

export function settleOpenWork(host: Pick<OutcomeDeps, 'sessionId' | 'emit' | 'bgTasks' | 'actions'>): void {
  host.bgTasks.settle(host.emit, host.sessionId, Date.now())
  closeOpenRows(host)
}

function closeOpenRows(host: Pick<OutcomeDeps, 'sessionId' | 'emit' | 'actions'>): void {
  const { sessionId } = host
  for (const actionId of host.actions.openIds()) {
    host.emit({ type: 'action.updated', sessionId, actionId, status: 'error', resultLabel: 'interrupted' })
  }
  host.actions.clear()
}

export function handleFailure(host: OutcomeDeps, err: unknown): TurnOutcome {
  settleOpenWork(host)
  host.input.close()
  const message = err instanceof Error ? err.message : String(err)
  const idle = !host.generations.hasPendingTurns()
  recordTurnError({ sessionId: host.sessionId, message, stderr: host.stderrTail().trim() }, idle)
  if (idle) {
    return { needsContinue: false, compacted: host.generations.compacted }
  }
  const kind = claudeFailure(message, `${host.stderrTail()}\n${host.generations.lastAssistantText}`)
  const failure = kind === 'other' && !host.sawInit() ? 'engine' : kind
  const shown = failure === 'engine' || failure === 'model' ? withReason(message, host.stderrTail()) : message
  const authReason = failure === 'auth' ? claudeAuthReason(message) : undefined
  host.generations.returnUnread()
  host.emit({
    type: 'turn.error',
    sessionId: host.sessionId,
    turnId: host.generations.currentTurnId(),
    message: shown,
    failure,
    ...(authReason && { authReason })
  })
  host.generations.complete('failed', shown, undefined, authReason)
  return { needsContinue: false, compacted: host.generations.compacted, deliberatelyEnded: true }
}

const REASON_MAX = 160

function withReason(message: string, stderr: string): string {
  const last = stderr.trim().split('\n').pop()?.trim()
  if (!last) return message
  return `${message}: ${last.length > REASON_MAX ? `${last.slice(0, REASON_MAX)}…` : last}`
}
