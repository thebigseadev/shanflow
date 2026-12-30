// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { sessionRoot } from '@shared/protocol'
import { useStore } from '../../store'
import { readTargets, type Targets } from './reviewTargetRows'

export { COMMITS, ReviewTargetItems, type Targets } from './reviewTargetRows'

export const sessionTargets = (sessionId: string, root: string): Promise<Targets> =>
  readTargets(sessionId, { branches: window.api.listBranchesAt(`${root}/.`), current: window.api.gitBranch(sessionId) })

export function useReviewTargets(
  sessionId: string | null,
  open: boolean
): [Targets | null, React.Dispatch<React.SetStateAction<Targets | null>>] {
  const [targets, setTargets] = useState<Targets | null>(null)
  useEffect(() => {
    setTargets(null)
    const session = useStore.getState().sessions.find((x) => x.id === sessionId)
    if (open && session) void sessionTargets(session.id, sessionRoot(session)).then(setTargets)
  }, [open, sessionId])
  return [targets, setTargets]
}

