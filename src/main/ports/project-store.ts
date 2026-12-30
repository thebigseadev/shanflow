// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Project } from '@shared/protocol'

export type FolderTrusted = (cwd: string) => boolean

export interface ProjectStore {
  listProjects(): Project[]
  getProject(id: string): Project | undefined
  findProjectByPath(path: string): Project | undefined
  upsertProject(project: Project): void
  deleteProject(id: string): void
}
