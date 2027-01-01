// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import {
  asGroupId,
  asProjectId,
  SCHEMA_VERSION,
  type AssignResult,
  type Group,
  type GroupResult,
  type Project
} from '@shared/protocol'
import { dropRows } from './row-keys'
import type { Persistence } from './store'

const UNGROUPED = 'ungrouped'

const foldName = (name: string): string => name.trim().toLowerCase()

export class GroupsStore {
  public constructor(private readonly persist: Persistence) {}

  private get data(): Persistence['data'] {
    return this.persist.data
  }

  public listGroups(): Group[] {
    return [...this.data.groups]
  }

  private nameTaken(projectId: string, name: string, exceptId?: string): boolean {
    const folded = foldName(name)
    return (
      this.data.groups.some((g) => g.projectId === projectId && g.id !== exceptId && foldName(g.name) === folded) ||
      this.data.worktrees.some((w) => w.projectId === projectId && !w.agentEntered && foldName(w.name) === folded)
    )
  }

  public createGroup(projectId: string, name: string): GroupResult {
    const trimmed = name.trim()
    if (!trimmed) return { ok: false, reason: 'empty' }
    if (foldName(trimmed) === UNGROUPED) return { ok: false, reason: 'reserved' }
    if (this.nameTaken(projectId, trimmed)) return { ok: false, reason: 'duplicate' }
    const group: Group = {
      id: asGroupId(randomUUID()),
      projectId: asProjectId(projectId),
      name: trimmed,
      createdAt: Date.now(),
      schemaVersion: SCHEMA_VERSION
    }
    this.data.groups.push(group)
    this.persist.save('groups', group.id)
    return { ok: true, group }
  }

  public renameGroup(groupId: string, name: string): GroupResult {
    const group = this.data.groups.find((g) => g.id === groupId)
    if (!group) return { ok: false, reason: 'missing' }
    const trimmed = name.trim()
    if (!trimmed) return { ok: false, reason: 'empty' }
    if (foldName(trimmed) === UNGROUPED) return { ok: false, reason: 'reserved' }
    if (this.nameTaken(group.projectId, trimmed, groupId)) return { ok: false, reason: 'duplicate' }
    group.name = trimmed
    this.persist.save('groups', group.id)
    return { ok: true, group }
  }

  public removeGroup(groupId: string): void {
    dropRows(this.persist, 'groups', (g) => g.id === groupId)
    const members = this.data.sessions.filter((s) => s.groupId === groupId)
    for (const session of members) delete session.groupId
    this.persist.save('sessions', ...members.map((s) => s.id))
  }

  public saveGroupOrder(projectId: string, orderedIds: string[]): Project | undefined {
    const project = this.data.projects.find((p) => p.id === projectId)
    if (!project) return undefined
    project.groupOrder = orderedIds
    this.persist.save('projects', projectId)
    return project
  }

  public assignSessionToGroup(sessionId: string, groupId: string | null): AssignResult {
    const session = this.data.sessions.find((s) => s.id === sessionId)
    if (!session) return { ok: false, reason: 'missing' }
    if (groupId === null) {
      delete session.groupId
      this.persist.save('sessions', sessionId)
      return { ok: true }
    }
    const group = this.data.groups.find((g) => g.id === groupId)
    if (!group) return { ok: false, reason: 'missing' }
    if (group.projectId !== session.projectId) return { ok: false, reason: 'cross-project' }
    session.groupId = asGroupId(groupId)
    this.persist.save('sessions', sessionId)
    return { ok: true }
  }
}
