// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { FolderTrustRules } from './folder-trust'

export const FOLDER_QUESTION_OFF: FolderTrustRules = {
  knownRoot: () => undefined,
  knownOrAddedRoot: () => undefined,
  addToSession: (_projectId, _dir, added) => void added(),
  addToNewSession: () => undefined,
  hasYes: () => true,
  startWith: () => {},
  sessionTrusted: () => true,
  add: async (picked, add) => {
    const projects = []
    for (const path of picked) projects.push(await add(path))
    return { projects }
  },
  ask: async () => null,
  answer: async () => []
}
