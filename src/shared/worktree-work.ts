// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { WorktreeFacts } from './protocol'

export const holdsWork = (f: WorktreeFacts): boolean =>
  f.uncommittedFiles + f.untrackedFiles + f.branchOnlyCommits > 0 || !!f.otherRepos?.length
