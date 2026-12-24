// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CardEvent } from './phone-card'
import type { PhoneHandlers } from './rpc-router'

export function denyCard(h: PhoneHandlers, e: CardEvent): Promise<void> | void {
  switch (e.type) {
    case 'permission.request':
      return h.answerPermission(e.request.id, 'deny')
    case 'message.confirm':
      return h.answerSendConfirm(e.requestId, false)
    case 'message.disambiguate':
      return h.answerDisambiguation(e.requestId, null)
    case 'elicitation.asked':
      return h.answerElicitation(e.elicitation.requestId, { action: 'decline' })
    case 'start.proposed':
      return h.answerStartSessions(e.requestId, e.tasks.map(({ index }) => ({ index, choice: 'decline' as const })))
    case 'schedule.proposed':
      return h.answerScheduleProposal(e.requestId, { answer: 'reject' })
  }
}
