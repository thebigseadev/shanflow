// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { normalizeLink, type ProjectId, type ProjectLink } from '@shared/protocol'
import { dropRows, ROW_KEY } from './row-keys'
import type { Persistence } from './store'

export class ProjectLinksStore {
  public constructor(private readonly persist: Persistence) {}

  private get data(): Persistence['data'] {
    return this.persist.data
  }

  public listLinks(): ProjectLink[] {
    return [...this.data.projectLinks]
  }

  public setLinksFor(projectId: string, partnerIds: string[]): ProjectLink[] {
    const host = this.data.projects.find((p) => p.id === projectId)
    if (!host) return this.listLinks()
    const valid = new Set(
      partnerIds.filter((id) =>
        this.data.projects.some(
          (p) => p.id === id && p.id !== projectId && p.workspaceId === host.workspaceId
        )
      )
    )
    this.dropLinksFor(projectId)
    const links = [...valid].map((id) => normalizeLink(host.id, id as ProjectId))
    this.data.projectLinks.push(...links)
    this.persist.save('projectLinks', ...links.map(ROW_KEY.projectLinks))
    return this.listLinks()
  }

  public dropLinksFor(projectId: string): void {
    dropRows(this.persist, 'projectLinks', (l) => l.a === projectId || l.b === projectId)
  }
}
