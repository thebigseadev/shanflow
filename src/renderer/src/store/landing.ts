// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Project, ProjectId, Session, WorkspaceId } from '@shared/protocol'
import { takeReloadNote } from '../failed/reload-note'
import { forgetDocked } from './panel-places'

interface Landing {
  view: 'firstrun' | 'new'
  opens: string | undefined
  selectedProjectId: ProjectId | null
  activeWorkspaceId: WorkspaceId
}

export function landOn(projects: Project[], sessions: Session[], workspaceId: WorkspaceId): Landing {
  const last = [...sessions].filter((s) => !s.archived).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0]
  const note = takeReloadNote()
  const project = projects.find((p) => p.id === note) ?? projects.find((p) => p.id === last?.projectId)
  if (note !== null && project) forgetDocked(project.id)
  return {
    view: projects.length === 0 ? 'firstrun' : 'new',
    opens: note === null && projects.length > 0 ? last?.id : undefined,
    selectedProjectId: project?.id ?? projects[0]?.id ?? null,
    activeWorkspaceId: project?.workspaceId ?? workspaceId
  }
}
