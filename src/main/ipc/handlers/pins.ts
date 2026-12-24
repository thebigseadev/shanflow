// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionId } from '@shared/protocol'
import type { HandlerContext, HandlersFor } from '../handler-context'

export function pinHandlers(ctx: HandlerContext): HandlersFor<'pinSession' | 'savePinOrder'> {
  return {
    pinSession: (sessionId: SessionId, pinned: boolean) => ctx.sessionStore.pinSession(sessionId, pinned),
    savePinOrder: (sessionIds: SessionId[]) => ctx.sessionStore.savePinOrder(sessionIds)
  }
}
