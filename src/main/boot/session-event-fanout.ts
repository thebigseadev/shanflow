// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { ChangesWatchRegistry } from '../changes/changes-watch-registry'
import type { ToolWindowRegistry } from '../windows/tool-windows'
import { sendReviewNames } from '../windows/review-window'
import { pushToTasksWindow } from '../windows/tasks-window'
import type { NearLimitWiring } from './near-limit-wiring'
import type { UsageEventTap } from '../analytics/usage-event-tap'
import type { RequestWiring } from './request-wiring'
import { logger } from '../platform/logger'

const tlog = logger('turn')

export interface SessionEventTaps {
  emit: (e: AgentEvent) => void
  watchRegistry: Pick<ChangesWatchRegistry, 'repoint'>
  nearLimit: Pick<NearLimitWiring, 'tap'>
  toolWindows: Pick<ToolWindowRegistry, 'pushTo' | 'getToolWindows' | 'placeTool' | 'sendNames'>
  usage?: Pick<UsageEventTap, 'tap'> | undefined
  requests?: Pick<RequestWiring, 'tap'> | undefined
}

export function fanOutSessionEvents(taps: SessionEventTaps): (e: AgentEvent) => void {
  return (e) => {
    if (e.type === 'sessions.refreshed') {
      taps.watchRegistry.repoint()
      taps.toolWindows.sendNames()
      sendReviewNames()
    }
    if (e.type === 'turn.error') turnFailed(e)
    if (e.type !== 'rate.limit') taps.emit(e)
    taps.nearLimit.tap(e)
    pushToTasksWindow(taps.toolWindows, e)
    taps.usage?.tap(e)
    taps.requests?.tap(e)
  }
}

function turnFailed(e: Extract<AgentEvent, { type: 'turn.error' }>): void {
  const account = e.planLimit === true || e.failure === 'auth' || e.failure === 'billing'
  const write = account ? tlog.info : tlog.warn
  write(`[${e.sessionId.slice(0, 8)}] turn failed (${e.planLimit ? 'plan-limit' : e.failure})${e.codes ? ` ${e.codes}` : ''}`)
}
