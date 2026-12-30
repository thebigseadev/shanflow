// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReaderPrefs } from '../DiffPane'
import type { ReaderFindings } from '../readerFindings'
import { useTextAtRef } from '../useTextAtRef'
import { CommitReader, commitFile } from './CommitReader'
import type { HistoryVM } from './historyModel'

export function HistoryReader({ sessionId, history, prefs, findings }: {
  sessionId: string | null
  history: HistoryVM
  prefs: ReaderPrefs
  findings?: ReaderFindings | undefined
}): React.JSX.Element {
  const file = commitFile(history.state)
  const folds = !file?.binary && (file?.changeType === 'M' || file?.changeType === 'R')
  const text = useTextAtRef(sessionId, history.state?.shown?.hash, folds ? file?.path : undefined)
  return (
    <div className="rev-body md-pane">
      <section className="review-diff tm-reader">
        <CommitReader history={history} prefs={prefs} findings={findings} fullText={folds ? (text ?? null) : undefined} />
      </section>
    </div>
  )
}
