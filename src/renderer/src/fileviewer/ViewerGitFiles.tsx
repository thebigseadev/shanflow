// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { ViewerGit, ViewerProject } from '@shared/protocol'
import { GitFilesContext } from '../components/lib/useGitFiles'

export function ViewerGitFiles({ project, children }: { project: ViewerProject | null; children: ReactNode }): React.JSX.Element {
  const [git, setGit] = useState<ViewerGit | null>(null)
  useEffect(() => window.api.onViewerGit(setGit), [])
  const sessionId = project?.sessionId
  const openChange = useCallback(
    (file: string, change: number) => {
      if (sessionId) void window.api.toMainWindow({ kind: 'open-change', sessionId, file, change })
    },
    [sessionId]
  )
  return <GitFilesContext.Provider value={{ root: git?.root ?? null, summary: git?.summary, openChange }}>{children}</GitFilesContext.Provider>
}
