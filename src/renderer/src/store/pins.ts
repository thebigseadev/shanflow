// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Project, Session } from '@shared/protocol'
import { projectsForWorkspace } from './session-sort'

export const isPinned = (s: Pick<Session, 'pinRank' | 'parentId'>): boolean => s.pinRank !== undefined && !s.parentId

export function pinnedSessions(sessions: readonly Session[], projects: Project[], workspaceId: string): Session[] {
  const here = new Set(projectsForWorkspace(projects, workspaceId).map((p) => p.id))
  return sessions.filter((s) => isPinned(s) && here.has(s.projectId)).sort((a, b) => a.pinRank! - b.pinRank!)
}

export function listedInPinned(sessions: readonly Session[]): ReadonlySet<string> {
  const pins = new Set(sessions.filter(isPinned).map((s) => s.id))
  return new Set(sessions.filter((s) => pins.has(s.parentId ?? s.id)).map((s) => s.id))
}
