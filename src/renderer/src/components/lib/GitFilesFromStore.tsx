// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionRoot } from '@shared/protocol'
import { useStore } from '../../store'
import { GitFilesContext } from './useGitFiles'

const openChange = (file: string, change: number): void => void useStore.getState().openReview({ file, change })

export function GitFilesFromStore({ children }: { children: React.ReactNode }): React.JSX.Element {
  const root = useStore((s) => {
    const x = s.sessions.find((y) => y.id === s.activeId)
    return x ? sessionRoot(x) : null
  })
  const summary = useStore((s) => (s.activeId ? s.changes[s.activeId] : undefined))
  return <GitFilesContext.Provider value={{ root, summary, openChange }}>{children}</GitFilesContext.Provider>
}
