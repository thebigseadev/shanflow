// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { WindowOfContext } from '../components/lib/placement/WindowOf'
import type { ReviewVM } from '../components/review/reviewVm'
import { ReviewBody } from '../components/review/ReviewBody'
import { useFileHead } from '../components/review/ReviewReaderHead'
import { useT } from '../i18n'
import type { ReaderPrefs } from './DiffPane'
import { HistoryReader } from './history/HistoryReader'
import { TimeMachine } from './tm/TimeMachine'
import { useReviewWindowState } from './useReviewWindowState'
import { WindowChangesList } from './WindowChangesList'
import { WindowFrame } from './WindowFrame'
import type { WindowVM } from './windowVm'

const prefsOf = (rx: ReviewVM): ReaderPrefs => ({
  layout: rx.layout,
  mdView: rx.mdView,
  opts: rx.readerOpts,
  onLayout: rx.setLayoutPersist,
  onMdView: rx.setMdViewPersist,
  onOpt: rx.toggleReaderOpt
})

export function ReviewApp(): React.JSX.Element {
  const t = useT()
  const rx = useReviewWindowState()
  return (
    <div className="review-shell review-window">
      {rx.activeId == null ? (
        <main className="review-body">
          <p className="review-empty">{t('review.window.loading')}</p>
        </main>
      ) : (
        <WindowOfContext.Provider value={rx.sessionTitle}>
          <ChangesWindow key={rx.activeId} rx={rx} sessionId={rx.activeId} />
        </WindowOfContext.Provider>
      )}
    </div>
  )
}

function ChangesWindow({ rx, sessionId }: { rx: WindowVM; sessionId: string }): React.JSX.Element {
  const inHistory = rx.history.state?.shown != null
  const { openRef, ...head } = useFileHead(rx, inHistory)
  const frame = { past: rx.tmOn, branch: rx.worktree?.branch, head, onPlacement: rx.place }
  if (rx.tmOn)
    return (
      <TimeMachine
        sessionId={sessionId}
        prefs={prefsOf(rx)}
        onExit={rx.toggleTm}
        frame={(list, reader, shown) => <WindowFrame {...frame} shown={shown} list={list} reader={() => reader} />}
      />
    )
  return (
    <WindowFrame
      {...frame}
      shown={inHistory ? (rx.history.state!.file ?? '') : (rx.selected?.path ?? '')}
      list={<WindowChangesList rx={rx} />}
      reader={(stop) =>
        inHistory ? (
          <HistoryReader sessionId={sessionId} history={rx.history} prefs={prefsOf(rx)} />
        ) : (
          <ReviewBody rx={rx} listBeside={stop.beside} openRef={openRef} />
        )
      }
    />
  )
}
