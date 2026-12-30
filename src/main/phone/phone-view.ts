// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { splitImageRefs } from '@shared/image-refs'
import type { AgentEvent, HistoryItem } from '@shared/protocol'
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

function withoutImages<T extends { images?: string[]; imageKeys?: string[] }>(row: T): Omit<T, 'images' | 'imageKeys'> {
  const { images: _, imageKeys: _keys, ...rest } = row
  return rest
}

export function withoutAttachments(e: AgentEvent): AgentEvent {
  switch (e.type) {
    case 'queue.injected': {
      const { attachments: _, ...rest } = e
      return rest
    }
    case 'prompt.sent':
    case 'message.injected': {
      const { images: _, ...rest } = e
      return rest
    }
    case 'sync.prompt':
      return { ...e, item: counted(e.item) }
    case 'action.started':
      return { ...e, action: withoutImages(e.action) }
    case 'action.updated':
      return withoutImages(e)
    default:
      return e
  }
}

function counted(item: Extract<HistoryItem, { kind: 'user' }>): Extract<HistoryItem, { kind: 'user' }> {
  const { paths, rest } = splitImageRefs(item.text)
  const imageCount = Math.max(item.images?.length ?? 0, paths.length)
  return imageCount ? { ...withoutImages(item), text: rest, imageCount } : item
}

export function withoutPictures(item: HistoryItem): HistoryItem {
  if (item.kind === 'user') return counted(item)
  return item.kind === 'action' ? { ...item, card: withoutImages(item.card) } : item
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
