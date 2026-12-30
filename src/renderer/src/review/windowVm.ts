// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CodeReviewTarget, InAppPlacement } from '@shared/protocol'
import { reviewSentence } from '@shared/code-review'
import type { PlacementMode } from '../components/lib/placement/mode'
import { offBranch } from '../components/review/reviewLogic'
import type { ReviewVM } from '../components/review/reviewVm'
import type { HistoryVM } from './history/historyModel'

export interface WindowVM extends ReviewVM {
  root: string
  sessionTitle: string
  history: HistoryVM
  openCommit: (pr: boolean) => void
  codeReview: (target: CodeReviewTarget) => void
  place: (m: PlacementMode) => void
}

type Doors = Pick<WindowVM, 'openFile' | 'openCommit' | 'codeReview' | 'place'>

const inApp = (m: PlacementMode): m is InAppPlacement => m === 'float' || m === 'dock' || m === 'full'

export function windowDoors(rx: Omit<ReviewVM, 'openFile'> & { history: HistoryVM }): Doors {
  const sessionId = rx.activeId!
  const away = offBranch(rx.revScope)
  return {
    openFile: (path, line) => void window.api.toMainWindow({ kind: 'open-file', sessionId, path, line, ...(away ? { ref: away } : {}) }),
    openCommit: (pr) => {
      if (rx.branchScoped) rx.setRevScope({ kind: 'working' })
      rx.openDock(true)
      if (pr) rx.setPrOpen(true)
    },
    codeReview: (target) => void window.api.toMainWindow({ kind: 'code-review', sessionId, text: reviewSentence(target) }),
    place: (placement) => {
      if (!inApp(placement)) return
      const past = rx.tmOn || rx.history.state?.shown != null
      const file = past ? undefined : rx.selected?.path
      const excluded = rx.workingFiles.map((f) => f.path).filter((p) => !rx.included.has(p))
      void window.api
        .toMainWindow({
          kind: 'place-changes',
          sessionId,
          placement,
          ...(file ? { file } : {}),
          carry: { message: rx.message, excluded, open: rx.dockOpen }
        })
        .then(() => window.close())
    }
  }
}
