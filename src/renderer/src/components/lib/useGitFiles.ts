// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { relativeTo } from './viewerPath'
import { createContext, useCallback, useContext, useMemo } from 'react'
import type { ChangesSummary, FileChange } from '@shared/protocol'

export interface GitFilesSource {
  root: string | null
  summary?: ChangesSummary | undefined
  openChange?: ((file: string, change: number) => void) | undefined
}

export const GitFilesContext = createContext<GitFilesSource>({ root: null })

export const useOpenChange = (): GitFilesSource['openChange'] => useContext(GitFilesContext).openChange

export function useGitFiles(): (absPath: string | undefined) => FileChange | undefined {
  const { root, summary } = useContext(GitFilesContext)
  const byPath = useMemo(() => new Map(summary?.files.map((f) => [f.path, f])), [summary])
  return useCallback((abs) => {
    const rel = root && abs && relativeTo(root, abs)
    return rel ? byPath.get(rel) : undefined
  }, [root, byPath])
}
