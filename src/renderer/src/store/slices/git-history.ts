// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionRoot, type GitCommit } from '@shared/protocol'
import {
  listHistory,
  loadMore,
  showCommit,
  showFile,
  stepCommit,
  type GitHistory,
  type HistoryPorts
} from '../../review/history/historyModel'
import { relativeTo } from '../../components/lib/viewerPath'
import { getT } from '../../i18n'
import type { State } from '../types'
import type { Slice, StoreGet, StoreSet } from './kit'
import { changesShownAt } from './changes-place'

export interface GitHistorySlice {
  gitHistory: GitHistory | null
  listGitHistory(sessionId: string): void
  loadMoreHistory(): void
  showGitCommit(sessionId: string, commit: GitCommit, file?: string | null): void
  stepGitCommit(dir: 1 | -1): void
  leaveGitHistory(): void
  openHistoryFile(path: string): void
  showFileCommit(absPath: string, commit: GitCommit): Promise<void>
}

const api = window.api

const portsOf = (set: StoreSet, get: StoreGet): HistoryPorts => ({
  cell: { get: () => get().gitHistory, set: (gitHistory) => set({ gitHistory }) },
  git: api
})

const openReader = (get: StoreGet): void => {
  const s = get()
  if (s.gitHistory?.shown && !s.reviewFull && !s.reviewDocked) void s.openReview()
}

interface Holder {
  id: string
  file: string
  lastActiveAt: number
}

function holderOf({ sessions, projects, activeId }: State, absPath: string): Holder | undefined {
  const holders = sessions.flatMap((s): Holder[] => {
    if (s.archived && s.id !== activeId) return []
    const project = projects.find((p) => p.id === s.projectId)
    const file = [sessionRoot(s), project?.path].map((r) => r && relativeTo(r, absPath)).find(Boolean)
    return file ? [{ id: s.id, file, lastActiveAt: s.lastActiveAt }] : []
  })
  const nearest = holders.sort((a, b) => a.file.length - b.file.length || b.lastActiveAt - a.lastActiveAt)
  return nearest.find((h) => h.id === activeId) ?? nearest[0]
}

export const createGitHistorySlice: Slice<GitHistorySlice> = (set, get) => ({
  gitHistory: null,

  listGitHistory: (sessionId) => listHistory(portsOf(set, get), sessionId),

  loadMoreHistory: () => void loadMore(portsOf(set, get)),

  showGitCommit: (sessionId, commit, file = null) => {
    if (get().tmOn) get().leaveTm()
    showCommit(portsOf(set, get), sessionId, commit, file)
    if (file) openReader(get)
  },

  stepGitCommit: (dir) => stepCommit(portsOf(set, get), dir),

  leaveGitHistory: () => {
    if (get().gitHistory) set({ gitHistory: null })
  },

  openHistoryFile: (path) => {
    showFile(portsOf(set, get), path)
    openReader(get)
  },

  showFileCommit: async (absPath, commit) => {
    const holder = holderOf(get(), absPath)
    if (!holder) return get().flashHint(getT()('review.history.noSession'), 6000)
    const { id, file } = holder
    if (get().activeId !== id) await get().openSession(id)
    get().showSide()
    if (changesShownAt(get()) == null) get().summonTool('changes')
    get().showGitCommit(id, commit, commit.path ?? file)
  }
})
