// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { defaultWorktreeBranch } from '@shared/worktree-names'
import { dropRows } from './row-keys'
import type { Persistence } from './store'

export interface PersistedWorktree {
  projectId: string
  path: string
  name: string
  branch: string
  base: string
  createdBranch: boolean
  madeBranch?: string | undefined
  createdAt?: number
  keptAt?: number
  agentEntered?: true
  outside?: true
  dismissed?: true
  nested?: true
  missing?: true
}

export const listedWorktree = (meta: PersistedWorktree): boolean => !meta.agentEntered && !meta.dismissed && !meta.nested && !meta.missing

export const madeByApp = (meta: PersistedWorktree, branch: string): boolean =>
  meta.madeBranch ? branch === meta.madeBranch : meta.createdBranch && branch === defaultWorktreeBranch(meta.name)

export function relisted(meta: PersistedWorktree): PersistedWorktree {
  if (!meta.nested) return meta
  const { nested: _made, agentEntered: _entered, ...kept } = meta
  return kept
}

export class WorktreesMetaStore {
  public constructor(private readonly persist: Persistence) {}

  private get data(): Persistence['data'] {
    return this.persist.data
  }

  public listWorktreeMeta(projectId: string): PersistedWorktree[] {
    return this.data.worktrees.filter((w) => w.projectId === projectId)
  }

  public getWorktreeMeta(path: string): PersistedWorktree | undefined {
    return this.data.worktrees.find((w) => w.path === path)
  }

  public upsertWorktreeMeta(meta: PersistedWorktree): void {
    const i = this.data.worktrees.findIndex((w) => w.path === meta.path)
    if (i >= 0) this.data.worktrees[i] = meta
    else this.data.worktrees.push(meta)
    this.persist.save('worktrees', meta.path)
  }

  public deleteWorktreeMeta(path: string): void {
    dropRows(this.persist, 'worktrees', (w) => w.path === path)
  }
}
