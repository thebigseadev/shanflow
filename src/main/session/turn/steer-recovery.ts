// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { logger } from '../../platform/logger'
import type { RecoveredSteer } from './turn-events'
import type { SendExtras } from './turn-dispatch'
import type { TurnSeams } from './turn-seams'

const log = logger('turn-dispatch')

export function returnRefusedSteer(seams: Pick<TurnSeams, 'emit' | 'events'>, sessionId: string, steer: RecoveredSteer, err: unknown): void {
  log.warn(`[${sessionId.slice(0, 8)}] steer refused — returned to the queue`, err instanceof Error ? err.message : String(err))
  seams.emit({ type: 'steer.returned', sessionId, clientMsgId: steer.clientMsgId })
  seams.events.publish('steerRecovered', sessionId, steer)
}

export const composedSteer = (text: string, { attachments, clientMsgId, mention, fromPhone }: SendExtras): RecoveredSteer => ({
  ...attachments,
  clientMsgId: clientMsgId ?? randomUUID(),
  text,
  mention,
  fromPhone
})
