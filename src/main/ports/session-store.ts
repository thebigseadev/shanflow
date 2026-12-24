// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Project, Session, SessionId } from '@shared/protocol'

export interface SessionStore {
  listSessions(open?: string): Session[]
  listAllSessions(): Session[]
  getSession(id: string): Session | undefined
  findByAgentSessionId(agentSessionId: string): Session | undefined
  upsertSession(session: Session): void
  deleteSession(id: string): void
  moveSession(sessionId: string, targetProjectId: string): { from: Session; to: Project } | undefined
  isHidden(agentSessionId: string): boolean
  repointAgentSessionId?(sessionId: string, agentSessionId: string): void
  retireAgentSessionId?(sessionId: string): void
  saveSessionOrder(projectId: string, orderedIds: string[]): Project | undefined
  saveSendTrust(sessionId: string, targets: string[]): void
  pinSession(sessionId: string, pinned: boolean): void
  savePinOrder(sessionIds: SessionId[]): void
  withBatch?<T>(fn: () => T): T
}
