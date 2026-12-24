// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { DeviceStore } from './devices'
import { isCard, phoneCard } from './phone-card'

export interface PhoneScope {
  session(id: string): boolean
  agent(agentSessionId: string): boolean
  project(id: string): boolean
}

export function sharingScope(
  devices: Pick<DeviceStore, 'sharing' | 'shares'>,
  find: { projectOf(sessionId: string): string | undefined; projectOfAgent(agentSessionId: string): string | undefined }
): PhoneScope {
  const shared = (project: string | undefined): boolean => devices.sharing.mode === 'all' || (project !== undefined && devices.shares(project))
  return { session: (id) => shared(find.projectOf(id)), agent: (id) => shared(find.projectOfAgent(id)), project: shared }
}

export function withoutAttachments(e: AgentEvent): AgentEvent {
  if (e.type !== 'queue.injected') return e
  const { attachments: _, ...rest } = e
  return rest
}

export function phoneView(e: AgentEvent, scope: PhoneScope): AgentEvent | null {
  if (isCard(e)) return scope.session(e.sessionId) ? phoneCard(e, scope.project) : null
  switch (e.type) {
    case 'presence':
      return {
        type: 'presence',
        runningAgentSessionIds: e.runningAgentSessionIds.filter((id) => scope.agent(id)),
        ...(e.warmSessionIds ? { warmSessionIds: e.warmSessionIds.filter((id) => scope.session(id)) } : {}),
        ...(e.atRisk ? { atRisk: e.atRisk.filter((r) => scope.session(r.sessionId)) } : {})
      }
    case 'project.scanned':
      return scope.project(e.projectId) ? e : null
    case 'sessions.refreshed':
      return e
    default: {
      const sid = (e as { sessionId?: unknown }).sessionId
      return typeof sid === 'string' && scope.session(sid) ? e : null
    }
  }
}
