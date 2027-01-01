// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { type Project } from '@shared/protocol'
import { dropRows } from './row-keys'
import type { Persistence } from './store'

export class ProjectsStore {
  public constructor(private readonly persist: Persistence) {}

  private get data(): Persistence['data'] {
    return this.persist.data
  }

  public listProjects(): Project[] {
    return [...this.data.projects].sort((a, b) => a.name.localeCompare(b.name))
  }

  public getProject(id: string): Project | undefined {
    return this.data.projects.find((p) => p.id === id)
  }

  public findProjectByPath(path: string): Project | undefined {
    return this.data.projects.find((p) => p.path === path)
  }

  public upsertProject(project: Project): void {
    const i = this.data.projects.findIndex((p) => p.id === project.id)
    if (i >= 0) this.data.projects[i] = project
    else this.data.projects.push(project)
    this.persist.save('projects', project.id)
  }

  public deleteProject(id: string): void {
    dropRows(this.persist, 'projects', (p) => p.id === id)
    dropRows(this.persist, 'sessions', (s) => s.projectId === id)
    dropRows(this.persist, 'groups', (g) => g.projectId === id)
    dropRows(this.persist, 'projectLinks', (l) => l.a === id || l.b === id)
    dropRows(this.persist, 'worktrees', (w) => w.projectId === id)
  }
}
