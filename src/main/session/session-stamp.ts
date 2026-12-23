// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'
import type { SessionStore } from '../ports'

export function stampSessionStatus(
  sessions: Pick<SessionStore, 'upsertSession'>,
  session: Session,
  status: Session['status']
): void {
  session.lastActiveAt = Date.now()
  session.status = status
  if (status === 'running') delete session.importedFrom
  sessions.upsertSession(session)
}
