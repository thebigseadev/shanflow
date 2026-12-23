// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Session } from '@shared/protocol'

export function withoutImportCopies(sessions: readonly Session[], open?: string): Session[] {
  const projects = new Map<string, string>(sessions.map((s) => [s.id, s.projectId]))
  return sessions.filter((s) => s.importedFrom === undefined || s.id === open || projects.get(s.importedFrom) !== s.projectId)
}
