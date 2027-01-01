// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { CreatedRequest } from '@shared/protocol'
import { useStore } from '../../store'
import { useDismiss } from '../lib/overlay/useDismiss'
import { prHost } from '../review/reviewLogic'
import { usePinnedAt, type MenuPos } from '../sidebar/RailMenu'
import { useT } from '../../i18n'
import { OutGlyph } from './glyphs'
import { RequestRow } from './RequestRow'
import { UnreadWhy } from './UnreadWhy'
import { useRequestReads } from './useRequestReads'
import { useUnread } from './useUnread'

const NEWEST = 20

function ProjectRow({ request, onClose }: { request: CreatedRequest; onClose: () => void }) {
  const { sessionId } = request
  const name = useStore((s) => (s.sessions.find((x) => x.id === sessionId) ?? s.archivedSessions.find((x) => x.id === sessionId))?.title)
  const openSearchHit = useStore((s) => s.openSearchHit)
  const open = (): void => {
    onClose()
    void openSearchHit(sessionId)
  }
  return <RequestRow request={request} sessionName={name} onSession={open} />
}

export function ProjectRequests({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const all = useStore((s) => s.createdRequests.requests)
  const home = useStore((s) => s.requestsHomes[projectId])
  const name = useStore((s) => s.projects.find((p) => p.id === projectId)?.name ?? '')
  const rows = useMemo(() => all.filter((r) => r.projectId === projectId).slice(0, NEWEST), [all, projectId])
  const t = useT()
  const read = useRequestReads('project', projectId)
  const unread = useUnread(rows)
  const host = rows[0]?.host ?? home?.host ?? 'github'
  const word = prHost(host === 'gitlab')
  return (
    <div className="rq-pop" onPointerEnter={unread ? read : undefined} role="dialog" aria-label={t('chrome.requests.inProject', { ...word, project: name })}>
      <div className="cap">{t('chrome.requests.inProject', { ...word, project: name })}</div>
      {rows.length ? (
        <>
          {unread && <UnreadWhy unread={unread} />}
          <div className="ls">
            {rows.map((r) => (
              <ProjectRow key={r.url} request={r} onClose={onClose} />
            ))}
          </div>
        </>
      ) : (
        <div className="rq-none">{t('chrome.requests.none', word)}</div>
      )}
      {home && (
        <a className="rq-all" href={home.url} target="_blank" rel="noreferrer">
          {t('chrome.requests.all', prHost(home.host === 'gitlab'))}
          <OutGlyph />
        </a>
      )}
    </div>
  )
}

export function PinnedProjectRequests({ projectId, pos, opener, onClose }: {
  projectId: string
  pos: MenuPos
  opener: React.RefObject<HTMLElement | null>
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const style = usePinnedAt(ref, pos)
  useDismiss(true, [ref, opener], onClose)
  useEffect(() => {
    const el = ref.current!
    const from = document.activeElement as HTMLElement | null
    el.focus()
    return () => {
      if (el.contains(document.activeElement) || document.activeElement === document.body) from?.focus()
    }
  }, [])
  return createPortal(
    <div ref={ref} className="rq-pin" style={style} tabIndex={-1} onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      <ProjectRequests projectId={projectId} onClose={onClose} />
    </div>,
    document.body
  )
}
