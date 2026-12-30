// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, type MutableRefObject } from 'react'
import { useStore } from '../../store'
import { useT } from '../../i18n'
import { useReviewState } from './useReviewState'
import { ReviewBody } from './ReviewBody'
import { ReviewReaderHead, useFileHead } from './ReviewReaderHead'
import { TmReaderPane } from './TmReaderPane'
import { HistoryReaderPane, useHistoryOn } from './HistoryReaderPane'
import { useCloseChanges, usePlaceChanges } from './usePlaceChanges'
import { useChangesSlide, useReadingPath } from './useChangesSlide'
import { useListStop, type ListStop } from '../lib/placement/ListStop'
import { MaximizeButton } from '../lib/placement/MaximizeButton'
import type { ReviewVM } from './reviewVm'

export function ReviewDockReader({ placement }: { placement: 'dock' | 'float' | 'full' }): React.JSX.Element {
  const rx = useReviewState()
  const history = useHistoryOn()
  const full = placement === 'full'
  const onPlacement = usePlaceChanges(rx.tmOn || history ? null : (rx.selected?.path ?? null))
  const close = useReaderClose(rx, full)
  const head = useFileHead(rx, history)
  const t = useT()
  const stop = useListStop()!
  const back = history && !stop.wide
  const reading = useReadingPath(rx)
  const tmPath = useStore((s) => s.tmFile?.path ?? null)
  const lt = useChangesSlide(history ? undefined : rx.tmOn ? tmPath : reading)
  const listTitle = rx.tmOn ? t('review.window.history') : t('review.window.changes')
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (full) rootRef.current!.focus({ preventScroll: true })
  }, [full])
  return (
    <div className="review-view review-dock" ref={rootRef} tabIndex={-1}>
      <ReviewReaderHead
        title={lt.cover ? listTitle : head.title}
        fileActs={lt.cover ? null : head.fileActs}
        maximize={<SoloButton stop={stop} />}
        placement={placement}
        onPlacement={onPlacement}
        {...(back ? { onBack: rx.back } : stop.beside ? {} : { lead: lt.toggle })}
        onClose={close.run}
        closeTitle={close.title}
      />
      <ReaderPane rx={rx} history={history} listBeside={stop.beside} openRef={head.openRef} />
      {!back && !stop.beside && lt.slide}
    </div>
  )
}

function useReaderClose(rx: ReviewVM, full: boolean): { run: () => void; title: string } {
  const t = useT()
  const hideChanges = useStore((s) => s.hideChanges)
  const closeAll = useCloseChanges()
  if (full) return { run: closeAll, title: t('review.changes.close') }
  return rx.tmOn ? { run: rx.back, title: t('review.tm.closePoint') } : { run: hideChanges, title: t('review.changes.close') }
}

function SoloButton({ stop }: { stop: ListStop }): React.JSX.Element | null {
  if (!stop.beside && !stop.solo) return null
  return <MaximizeButton maximized={stop.solo} onToggle={() => stop.setSolo(!stop.solo)} />
}

function ReaderPane(p: { rx: ReviewVM; history: boolean; listBeside: boolean; openRef: MutableRefObject<(() => void) | null> }): React.JSX.Element {
  if (p.history) return <HistoryReaderPane />
  if (p.rx.tmOn) return <TmReaderPane />
  return <ReviewBody rx={p.rx} listBeside={p.listBeside} openRef={p.openRef} />
}
