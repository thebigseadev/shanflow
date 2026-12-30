// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ReaderPrefs } from '../DiffPane'
import { tmApi } from './api'
import type { TimelinePoint, TimelinePointDiff } from './contract'
import { fixtureTmApi } from './fixtures'
import { filterPoints, type TimelineScope } from './timelineScope'
import { HistoryBlank } from './HistoryBlank'
import { HistoryPane } from './HistoryPane'
import { shownFile } from './PointFiles'
import { TmPointDiff } from './TmPointDiff'
import { useTransport } from './useTransport'
import { trace } from '../../components/lib/trace'
import { useT } from '../../i18n'

const log = trace('tm')

export function TimeMachine({
  sessionId,
  prefs,
  onExit,
  frame
}: {
  sessionId: string
  prefs: ReaderPrefs
  onExit: () => void
  frame: (list: ReactNode, reader: ReactNode, shown: string | null) => ReactNode
}) {
  const t = useT()
  const api = useMemo(
    () => tmApi() ?? (window.location.protocol === 'http:' ? fixtureTmApi() : null),
    []
  )

  const [points, setPoints] = useState<TimelinePoint[]>([])
  const [scope, setScope] = useState<TimelineScope>({
    kind: 'session',
    sessionId,
    name: t('review.tm.thisSession')
  })
  const [diffCache, setDiffCache] = useState<Record<string, TimelinePointDiff>>({})
  const requested = useRef(new Set<string>())

  useEffect(() => {
    if (!api) return
    const off = api.onTimeline((push) => {
      if (push.sessionId !== sessionId) return
      if (push.kind === 'snapshot') setPoints(push.points)
      else if (push.kind === 'append') setPoints((prev) => [...prev, push.point])
      else {
        if (push.gloss.state === 'failed') requested.current.delete(push.pointId)
        setPoints((prev) =>
          prev.map((p) => (p.pointId === push.pointId ? { ...p, gloss: push.gloss } : p))
        )
      }
    })
    log('enter', { sessionId })
    void api.enterTimeMachine(sessionId)
    return () => {
      off()
      log('leave', { sessionId })
      void api.leaveTimeMachine(sessionId)
    }
  }, [api, sessionId])

  const filtered = useMemo(() => filterPoints(points, scope), [points, scope])
  const { state, dispatch } = useTransport(filtered.length)
  const selected = filtered[state.sel] as TimelinePoint | undefined

  useEffect(() => {
    const id = selected?.pointId
    if (!api || !id || diffCache[id]) return
    let cancelled = false
    log('point.fetch', { pointId: id })
    api
      .readTimelinePointDiff(sessionId, id)
      .then((d) => {
        if (!cancelled) setDiffCache((prev) => ({ ...prev, [id]: d }))
      })
      .catch(() => {
        if (!cancelled) setDiffCache((prev) => ({ ...prev, [id]: { pointId: id, files: [] } }))
      })
    return () => {
      cancelled = true
    }
  }, [api, sessionId, selected?.pointId, diffCache])

  const summarize = (pointId: string): void => {
    if (!api || requested.current.has(pointId)) return
    requested.current.add(pointId)
    log('gloss.fetch', { pointId })
    void api.requestPointGloss(sessionId, pointId)
  }

  useEffect(() => {
    const row = document.activeElement
    if (!row?.matches('.tm-spine .tp-row')) return
    row.parentElement?.querySelector<HTMLElement>('.tp-row.on')?.focus({ preventScroll: true })
  }, [state.sel])

  const diff = selected ? diffCache[selected.pointId] : undefined
  const [pick, setPick] = useState<{ pointId: string; path: string } | null>(null)
  const show = (path: string): void => {
    if (selected) setPick({ pointId: selected.pointId, path })
  }

  const shownPath = selected ? shownFile(selected, pick) : null
  return frame(
      <HistoryPane
        allPoints={points}
        points={filtered}
        selIdx={state.sel}
        scope={scope}
        shownPath={shownPath}
        onFile={show}
        onSummarize={summarize}
        transport={{
          playing: state.playing,
          speed: state.speed,
          live: state.live,
          onStep: (delta) => {
            log('step', { dir: delta > 0 ? 'next' : 'prev' })
            dispatch({ type: 'step', delta })
          },
          onPlayPause: () => {
            log('playPause', { wasPlaying: state.playing })
            dispatch({ type: 'playPause' })
          },
          onSpeed: (speed) => {
            log('speed', { speed })
            dispatch({ type: 'setSpeed', speed })
          },
          onLive: () => {
            log('goLive')
            dispatch({ type: 'goLive' })
          }
        }}
        onSelect={(i) => {
          log('scrub', { index: i, total: filtered.length })
          dispatch({ type: 'select', index: i, user: true })
        }}
        onScope={(s) => {
          log('scope.filter', { kind: s.kind })
          setScope(s)
        }}
        onExit={onExit}
        blank={
          points.length === 0 ? (
            <HistoryBlank />
          ) : undefined
        }
      />,
    <div className="rev-body md-pane">
      <section className="review-diff tm-reader">
        {selected && (
          <TmPointDiff
            sessionId={sessionId}
            point={selected}
            prev={filtered[state.sel - 1]}
            turn={scope.kind === 'session' ? state.sel + 1 : null}
            diff={diff}
            shownPath={shownPath}
            onShow={show}
            prefs={prefs}
          />
        )}
      </section>
    </div>,
    shownPath
  )
}
