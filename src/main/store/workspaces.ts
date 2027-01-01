// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import {
  asWorkspaceId,
  DEFAULT_WORKSPACE_ID,
  SCHEMA_VERSION,
  WORKSPACE_COLORS,
  type ProjectId,
  type Workspace,
  type WorkspaceColor,
  type WorkspaceId,
  type WorkspaceTabs
} from '@shared/protocol'
import { dropRows } from './row-keys'
import { nextWorkspaceColor, normalizeTabs } from './store-migration'
import type { Persistence } from './store'

export class WorkspacesStore {
  public constructor(private readonly persist: Persistence) {}

  private get data(): Persistence['data'] {
    return this.persist.data
  }

  public listWorkspaces(): Workspace[] {
    return [...this.data.workspaces]
  }

  public getWorkspaceTabs(): WorkspaceTabs {
    return { ...this.data.workspaceTabs }
  }

  public getActiveWorkspaceId(): WorkspaceId {
    return this.data.workspaceTabs.activeId
  }

  public saveWorkspaceTabs(tabs: WorkspaceTabs): void {
    this.data.workspaceTabs = tabs
    normalizeTabs(this.data)
    this.persist.saveValue('workspaceTabs')
  }

  public createWorkspace(name: string): Workspace {
    const ws: Workspace = {
      id: asWorkspaceId(randomUUID()),
      name: name.trim() || 'New workspace',
      createdAt: Date.now(),
      color: nextWorkspaceColor(this.data.workspaces),
      schemaVersion: SCHEMA_VERSION
    }
    this.data.workspaces.push(ws)
    this.persist.save('workspaces', ws.id)
    return ws
  }

  public renameWorkspace(workspaceId: string, name: string): void {
    const ws = this.data.workspaces.find((w) => w.id === workspaceId)
    if (!ws) return
    ws.name = name.trim() || ws.name
    this.persist.save('workspaces', ws.id)
  }

  public setWorkspaceColor(workspaceId: string, color: WorkspaceColor): void {
    const ws = this.data.workspaces.find((w) => w.id === workspaceId)
    if (!ws || !WORKSPACE_COLORS.includes(color)) return
    ws.color = color
    this.persist.save('workspaces', ws.id)
  }

  public saveProjectOrder(workspaceId: string, projectIds: ProjectId[]): void {
    const ws = this.data.workspaces.find((w) => w.id === workspaceId)
    if (!ws) return
    ws.projectOrder = projectIds
    this.persist.save('workspaces', ws.id)
  }

  public removeWorkspace(workspaceId: string): WorkspaceTabs {
    if (workspaceId === DEFAULT_WORKSPACE_ID) return this.getWorkspaceTabs()
    dropRows(this.persist, 'workspaces', (w) => w.id === workspaceId)
    this.data.workspaceTabs.openIds = this.data.workspaceTabs.openIds.filter(
      (id) => id !== workspaceId
    )
    if (this.data.workspaceTabs.activeId === workspaceId) {
      this.data.workspaceTabs.activeId = DEFAULT_WORKSPACE_ID
    }
    normalizeTabs(this.data)
    this.persist.saveValue('workspaceTabs')
    return this.getWorkspaceTabs()
  }

  public moveProjectToWorkspace(projectId: string, workspaceId: string): void {
    const project = this.data.projects.find((p) => p.id === projectId)
    if (!project || !this.data.workspaces.some((w) => w.id === workspaceId)) return
    if (project.workspaceId === workspaceId) return
    const left = this.data.workspaces.find((w) => w.id === project.workspaceId)
    if (left?.projectOrder) {
      left.projectOrder = left.projectOrder.filter((id) => id !== projectId)
      this.persist.save('workspaces', left.id)
    }
    project.workspaceId = asWorkspaceId(workspaceId)
    this.persist.save('projects', projectId)
    dropRows(this.persist, 'projectLinks', (l) => l.a === projectId || l.b === projectId)
  }
}
