// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionRoot } from '@shared/protocol'
import { reviewSentence } from '@shared/code-review'
import { useStore } from '../../store'
import { useStoreHistory } from '../review/useHistoryVm'
import { sessionTargets } from '../composer/reviewTargets'
import { useReviewRunning } from '../thread/review/code-reviews'
import type { LatestFindings } from '../review/findings/useFindingsView'
import { CodeReviewDoorView } from './CodeReviewDoorView'
import { openCount } from './findings'

export function CodeReviewDoor({ sessionId, findings, listed }: { sessionId: string; findings: LatestFindings | null; listed: boolean }) {
  const s = useStore.getState
  return (
    <CodeReviewDoorView
      busy={useReviewRunning(sessionId)}
      found={findings ? openCount(findings.items) : 0}
      listed={listed}
      files={useStore((st) => st.changes[sessionId]?.files.length ?? 0)}
      history={useStoreHistory(sessionId)}
      loadTargets={() => sessionTargets(sessionId, sessionRoot(s().sessions.find((x) => x.id === sessionId)!))}
      onWalk={findings ? () => void s().walkFindings(sessionId, findings.review) : undefined}
      onReview={(target) => void s().sendComposed({ sessionId, text: reviewSentence(target) })}
    />
  )
}
