// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProjectId, WorkspaceColor, WorkspaceId } from '@shared/protocol'
import { trace } from '../../components/lib/trace'
import type { StoreGet, StoreSet } from './kit'

const api = window.api
const log = trace('store')

export interface WorkspaceEdits {
  renameWorkspace(id: WorkspaceId, name: string): Promise<void>
  setWorkspaceColor(id: WorkspaceId, color: WorkspaceColor): void
  arrangeProjects(ids: ProjectId[]): void
  moveProjectToWorkspace(projectId: ProjectId, workspaceId: WorkspaceId): Promise<void>
}

export const workspaceEdits = (set: StoreSet, get: StoreGet): WorkspaceEdits => ({
  async renameWorkspace(id, name) {
    if (!name.trim()) return
    await api.renameWorkspace(id, name.trim())
    set((s) => ({
      workspaces: s.workspaces.map((w) => (w.id === id ? { ...w, name: name.trim() } : w))
    }))
  },

  setWorkspaceColor: (id, color) => {
    set((s) => ({ workspaces: s.workspaces.map((w) => (w.id === id ? { ...w, color } : w)) }))
    void api.setWorkspaceColor(id, color)
  },

  arrangeProjects: (ids) => {
    const id = get().activeWorkspaceId
    log('api.saveProjectOrder', { workspaceId: id, projects: ids.length })
    set((s) => ({ workspaces: s.workspaces.map((w) => (w.id === id ? { ...w, projectOrder: ids } : w)) }))
    void api.saveProjectOrder(id, ids)
  },

  async moveProjectToWorkspace(projectId, workspaceId) {
    await api.moveProjectToWorkspace(projectId, workspaceId)
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, workspaceId } : p
      ),
      workspaces: s.workspaces.map((w) =>
        w.projectOrder?.includes(projectId) ? { ...w, projectOrder: w.projectOrder.filter((id) => id !== projectId) } : w
      ),
      projectLinks: s.projectLinks.filter((l) => l.a !== projectId && l.b !== projectId)
    }))
  }
})
