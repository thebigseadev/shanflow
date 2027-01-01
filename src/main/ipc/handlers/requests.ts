// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RequestScope } from '@shared/protocol'
import type { HandlerContext, HandlersFor } from '../handler-context'

export function requestHandlers(
  ctx: HandlerContext
): HandlersFor<'listRequests' | 'refreshRequests' | 'requestsHome' | 'openRequest' | 'branchSignedOut'> {
  return {
    listRequests: () => ctx.requests.list(),
    refreshRequests: (scope: RequestScope) => ctx.requests.refresh(scope),
    requestsHome: (projectId: string) => ctx.requests.home(projectId),
    openRequest: (sessionId: string) => ctx.requests.openOn(sessionId),
    branchSignedOut: (sessionId: string) => ctx.requests.signedOutOn(sessionId)
  }
}
