// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, type ReactNode } from 'react'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { MaximizeButton } from '../components/lib/placement/MaximizeButton'
import { SplitLayout, useListSplit, type ListStop } from '../components/lib/placement/ListStop'
import { useListToggle } from '../components/lib/placement/ListToggle'
import { SurfaceHead } from '../components/lib/placement/SurfaceHead'
import { WindowOf } from '../components/lib/placement/WindowOf'
import type { PlacementMode } from '../components/lib/placement/mode'
import { ReviewReaderHead } from '../components/review/ReviewReaderHead'
import { WorktreeLabel } from '../components/review/WorktreeLabel'
import { useT } from '../i18n'

export interface WindowHead {
  title: ReactNode
  fileActs: ReactNode
}

export function WindowFrame({ past, branch, shown, head, onPlacement, list, reader }: {
  past: boolean
  branch: string | undefined
  shown: string | null
  head: WindowHead
  onPlacement: (m: PlacementMode) => void
  list: ReactNode
  reader: (stop: ListStop) => ReactNode
}): React.JSX.Element {
  const t = useT()
  const { stop, probe } = useListSplit('changes', 'window', true, { routerEsc: false })
  const panel = <div className="pfacet show">{list}</div>
  const lt = useListToggle({
    itemKey: shown,
    beside: stop.beside,
    onColumn: stop.wide ? stop.toggle : undefined,
    list: {
      items: past ? '.tp-row, .tp-files > .rfile' : '.rfile',
      current: past ? '.tp-row.on' : '.rfile.sel',
      width: stop.list,
      body: () => panel
    }
  })
  const rootRef = useCallback((el: HTMLDivElement | null) => el?.focus({ preventScroll: true }), [])
  return (
    <>
      <SplitLayout
        stop={stop}
        tool="changes"
        list={
          <>
            <SurfaceHead
              dock
              title={
                <>
                  <span className="chg-title">{t(past ? 'review.window.history' : 'review.window.changes')}</span>
                  <WindowOf />
                </>
              }
              meta={branch && <WorktreeLabel branch={branch} />}
              lead={lt.toggle}
              placement="window"
              allowedModes={[]}
              onPlacement={onPlacement}
              switcherLabel={t('review.changes.placement')}
            />
            <ErrorBoundary>{panel}</ErrorBoundary>
          </>
        }
        item={
          <div className="review-view review-dock" ref={rootRef} tabIndex={-1}>
            <ReviewReaderHead
              title={head.title}
              fileActs={head.fileActs}
              maximize={(stop.beside || stop.solo) && <MaximizeButton maximized={stop.solo} onToggle={() => stop.setSolo(!stop.solo)} />}
              placement="window"
              onPlacement={onPlacement}
              lead={stop.beside ? undefined : lt.toggle}
            />
            <ErrorBoundary of={shown}>{reader(stop)}</ErrorBoundary>
            {!stop.beside && lt.slide}
          </div>
        }
      />
      {probe}
    </>
  )
}
