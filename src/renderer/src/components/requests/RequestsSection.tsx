// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../../store'
import { prHost } from '../review/reviewLogic'
import { useT } from '../../i18n'
import { RequestRow } from './RequestRow'
import { UnreadWhy } from './UnreadWhy'
import { useRequestReads } from './useRequestReads'

const SHOWN = 4

export function RequestsSection({ sessionId, projectId, wholeOpen, onWhole }: {
  sessionId: string
  projectId: string
  wholeOpen: boolean
  onWhole: (anchor: HTMLElement) => void
}) {
  const all = useStore((s) => s.createdRequests.requests)
  const loadHome = useStore((s) => s.loadRequestsHome)
  const mine = useMemo(() => all.filter((r) => r.sessionId === sessionId), [all, sessionId])
  const [more, setMore] = useState(false)
  const t = useT()
  const any = mine.length > 0
  useRequestReads('session', sessionId)
  useEffect(() => {
    if (any) void loadHome(projectId)
  }, [any, projectId, loadHome])
  if (!any) return null
  const folds = mine.length > SHOWN + 1
  const { host } = mine[0]!
  return (
    <section className="dtl-sec">
      <div className="dtl-sh">
        {t('chrome.requests.head', prHost(host === 'gitlab'))}
        <button type="button" className="act" aria-haspopup="dialog" aria-expanded={wholeOpen} onClick={(e) => onWhole(e.currentTarget)}>
          {t('chrome.requests.whole')}
        </button>
      </div>
      <UnreadWhy host={host} />
      {(folds && !more ? mine.slice(0, SHOWN) : mine).map((r) => (
        <RequestRow key={r.url} request={r} />
      ))}
      {folds && (
        <button type="button" className="dtl-more" onClick={() => setMore(!more)}>
          {more ? t('common.showLess') : t('chrome.details.showNMore', { n: mine.length - SHOWN })}
        </button>
      )}
    </section>
  )
}
