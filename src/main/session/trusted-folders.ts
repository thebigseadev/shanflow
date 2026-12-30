// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { checkoutRoots, realpathOr } from '../platform/checkout-roots'
import { isWithinPath, samePath } from '../platform/path-key'
import type { FolderTrusted, ProjectStore } from '../ports'

const rootOf = (path: string): string => checkoutRoots(path)[0]

export const trustedFolders =
  (projects: Pick<ProjectStore, 'listProjects'>): FolderTrusted =>
  (cwd) => {
    const root = rootOf(cwd)
    return projects
      .listProjects()
      .some((p) => p.trustedRoot && (samePath(p.trustedRoot, root) || (isWithinPath(realpathOr(cwd), p.path) && samePath(rootOf(p.path), root))))
  }
