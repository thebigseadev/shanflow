// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { QueueItemView } from '@shared/protocol'
import { useStore } from '../../../store'
import { onTrust } from '../../../store/slices/folder-trust'
import { trace } from '../../lib/trace'
import { QueueRow } from './QueueRow'
import { reorder } from './reorder'
import { getT, useT } from '../../../i18n'

const log = trace('queue')

const VISIBLE = 3
const LIFT_MS = 240

function headTitle(paused: boolean, held: boolean): string {
  const t = getT()
  if (held) return t('thread.queue.pausedByStop')
  return t(paused ? 'thread.queue.heldUntilResume' : 'thread.queue.runsAfter')
}

function QueueHead({ n, paused, held, onPause }: { n: number; paused: boolean; held: boolean; onPause: () => void }) {
  const t = useT()
  return (
    <div className="qt-head">
      <span
        className="qt-glyph"
        role="img"
        aria-label={t('thread.queue.queued')}
        data-tip={headTitle(paused, held)}
      >
        <svg viewBox="0 0 14 14">
          <path d="M2.5 4 H11.5 M2.5 7 H11.5 M2.5 10 H8.5" />
        </svg>
      </span>
      <span className="qt-count num">{n}</span>
      {paused && <span className="qt-held">{t('thread.queue.paused')}</span>}
      <button
        className="qt-pause"
        aria-label={t(paused ? 'thread.queue.resumeLabel' : 'thread.queue.pauseLabel')}
        data-tip={t(paused ? 'thread.queue.resumeTip' : 'thread.queue.pauseTip')}
        onClick={onPause}
      >
        {paused ? (
          <svg
            className="pico"
            viewBox="0 0 12 12"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 3 L9 6 L4 9 Z" />
          </svg>
        ) : (
          <svg className="pico" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
            <rect x="3.2" y="2.5" width="1.8" height="7" rx=".6" />
            <rect x="7" y="2.5" width="1.8" height="7" rx=".6" />
          </svg>
        )}
      </button>
    </div>
  )
}

function MoreRow({ mark, label, onClick }: { mark?: string; label: string; onClick: () => void }) {
  return (
    <li className="qt-more">
      <button onClick={onClick}>
        <span className="qt-pos">{mark}</span>
        {label}
      </button>
    </li>
  )
}

export function QueueTail({ sessionId }: { sessionId: string }) {
  const view = useStore((s) => s.queueView[sessionId])
  const payloads = useStore((s) => s.queuedPayloads[sessionId])
  const [expanded, setExpanded] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const [liftingIds, setLiftingIds] = useState<readonly string[]>([])
  const liftTimers = useRef(new Map<string, number>())
  useEffect(() => {
    const timers = liftTimers.current
    return () => {
      for (const t of timers.values()) window.clearTimeout(t)
      timers.clear()
    }
  }, [])
  const rootRef = useRef<HTMLDivElement>(null)
  const refocus = useRef<{ id: string; dir: number } | null>(null)
  useEffect(() => {
    const r = refocus.current
    refocus.current = null
    const li = r && [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-qid]') ?? [])].find((el) => el.dataset.qid === r.id)
    if (li) li.querySelector<HTMLElement>(`.qt-move[data-dir="${r.dir}"]`)?.focus()
  })

  const items = view?.items ?? []
  const held = view?.held ?? false
  const paused = (view?.paused ?? false) || held
  if (items.length === 0) return null

  const s = useStore.getState()
  const n = items.length
  const ids = items.map((it) => it.id)
  const shown = expanded ? items : items.slice(0, VISIBLE)
  const hidden = n - shown.length

  const steerIn = (item: QueueItemView) => onTrust(s.sessionTrusted(sessionId), () => lift(item))

  const lift = (item: QueueItemView) => {
    if (liftTimers.current.has(item.id)) return
    log('steer-in', { sid: sessionId, id: item.id, kind: item.kind })
    setLiftingIds((lifting) => [...lifting, item.id])
    const t = window.setTimeout(() => {
      liftTimers.current.delete(item.id)
      setLiftingIds((lifting) => lifting.filter((x) => x !== item.id))
      if (item.kind === 'own') void s.sendQueuedNow(sessionId, item.id)
      else void s.deliverInbound(sessionId, item.id)
    }, LIFT_MS)
    liftTimers.current.set(item.id, t)
  }

  const drop = (targetId: string) => {
    if (!dragId || dragId === targetId) return
    const from = ids.indexOf(dragId)
    const at = ids.indexOf(targetId)
    log('reorder', { sid: sessionId, id: dragId, before: targetId })
    s.reorderQueue(sessionId, reorder(ids, dragId, from < at ? at - 1 : at))
  }

  const move = (id: string, dir: -1 | 1) => {
    const to = ids.indexOf(id) + dir
    if (to < 0 || to >= n) return
    log('move', { sid: sessionId, id, dir })
    if (to >= VISIBLE) setExpanded(true)
    refocus.current = { id, dir }
    s.reorderQueue(sessionId, reorder(ids, id, to))
  }

  const drag = { dragId, overId, setDragId, setOverId, drop }

  return (
    <div className={`queue-tail${paused ? ' paused' : ''}`} ref={rootRef}>
      <QueueHead
        n={n}
        paused={paused}
        held={held}
        onPause={() => {
          log('pause', { sid: sessionId, paused: !paused })
          s.setQueuePaused(sessionId, !paused)
        }}
      />
      <ul className="qt-rows">
        {shown.map((item, i) => (
          <QueueRow
            key={item.id}
            sessionId={sessionId}
            item={item}
            pos={i + 1}
            n={n}
            prompt={payloads?.[item.id]}
            lifting={liftingIds.includes(item.id)}
            drag={drag}
            onMove={(dir) => move(item.id, dir)}
            onSteerIn={() => steerIn(item)}
          />
        ))}
        {hidden > 0 && <MoreRow mark="⋯" label={getT()('thread.queue.more', { count: String(hidden) })} onClick={() => setExpanded(true)} />}
        {expanded && n > VISIBLE && <MoreRow label={getT()('thread.queue.showLess')} onClick={() => setExpanded(false)} />}
      </ul>
    </div>
  )
}
