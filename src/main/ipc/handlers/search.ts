// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SearchScope, Session } from '@shared/protocol'
import { withoutImportCopies } from '../../store/import-copies'
import { SearchIndex } from '../../search/search-index'
import type { HandlerContext, HandlersFor } from '../handler-context'

const inScope = (s: Session, scope?: SearchScope): boolean =>
  !scope?.projectIds?.length || scope.projectIds.includes(s.projectId)

export function searchHandlers(ctx: HandlerContext): HandlersFor<'searchSessions' | 'warmSearch'> {
  const index = new SearchIndex((sessionId) => ctx.manager.reads.getHistory(sessionId))
  const sessions = (scope?: SearchScope): Session[] => withoutImportCopies(ctx.sessionStore.listAllSessions()).filter((s) => inScope(s, scope))
  return {
    searchSessions: (query: string, scope?: SearchScope) => index.search(sessions(scope), query),
    warmSearch: async (scope?: SearchScope) => index.warm(sessions(scope))
  }
}
