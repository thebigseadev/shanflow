// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CollectionName, Persistence, StoredCollections, StoredRows } from './store'

const pairKey = (first: string, second: string): string => JSON.stringify([first, second])

export const ROW_KEY: { readonly [Name in CollectionName]: (row: StoredRows[Name]) => string } = {
  projects: (project) => project.id,
  sessions: (session) => session.id,
  groups: (group) => group.id,
  workspaces: (workspace) => workspace.id,
  projectLinks: (link) => `${link.a}|${link.b}`,
  permissionPolicies: (policy) => pairKey(policy.projectPath, policy.toolName),
  browserSiteGrants: (grant) => pairKey(grant.projectPath, grant.host),
  hiddenAgentSessionIds: (id) => id,
  worktrees: (worktree) => worktree.path
}

export function dropRows<Name extends CollectionName>(persist: Persistence, name: Name, isGone: (row: StoredRows[Name]) => boolean): void {
  const { [name]: rows }: StoredCollections = persist.data
  const gone = rows.filter(isGone)
  if (gone.length === 0) return
  Object.assign(persist.data, { [name]: rows.filter((row) => !isGone(row)) })
  persist.save(name, ...gone.map(ROW_KEY[name]))
}
