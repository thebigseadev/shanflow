// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HandlerContext, HandlersFor } from '../handler-context'

export function updateHandlers(ctx: HandlerContext): HandlersFor<'getUpdateState' | 'startUpdate' | 'skipUpdate' | 'restartToUpdate'> {
  return {
    getUpdateState: () => ctx.updates.state(),
    startUpdate: () => ctx.updates.start(),
    skipUpdate: () => ctx.updates.skip(),
    restartToUpdate: () => void ctx.updates.restart()
  }
}
