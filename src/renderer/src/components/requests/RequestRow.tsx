// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CreatedRequest } from '@shared/protocol'
import { useNow } from '../lib/useNow'
import { isJustNow, relTime } from '../lib/rel-time'
import { useT } from '../../i18n'
import { ChatGlyph, OutGlyph, StateGlyph } from './glyphs'
import { requestLabel, requestNumber, requestState } from './requestLabel'

const WEEK_MS = 7 * 24 * 60 * 60_000

function createdWhen(t: ReturnType<typeof useT>, at: number, now: number): string {
  if (isJustNow(at, now)) return t('chrome.time.justNow')
  return now - at < WEEK_MS ? t('chrome.time.ago', { time: relTime(at, now) }) : t.date(at, { month: 'short', day: 'numeric' })
}

const repoOf = (url: string): string => url.replace(/^https?:\/\//, '').replace(/\/(?:pull|(?:-\/)?merge_requests)\/\d+$/, '')

export function RequestRow({ request: r, sessionName, onSession }: {
  request: CreatedRequest
  sessionName?: string | undefined
  onSession?: () => void
}) {
  const now = useNow()
  const t = useT()
  const number = requestNumber(r)
  const title = r.title ?? requestLabel(r, t)
  const state = requestState(r, t)
  const when = createdWhen(t, r.createdAt, now)
  return (
    <div className="rq">
      <StateGlyph state={r.state} />
      <div className="rq-b">
        <div className="rq-l1">
          <a
            className="rq-t"
            href={r.url}
            target="_blank"
            rel="noreferrer"
            aria-label={state ? `${title}, ${number}, ${state}` : title}
            {...(r.title ? { 'data-tip': title, 'data-tip-cut': '' } : { 'data-tip': r.url })}
          >
            {title}
          </a>
          <OutGlyph />
        </div>
        <div className="rq-l2">
          {state ? (
            <span>
              {number} · <span className="rq-st">{state}</span> · {when}
            </span>
          ) : (
            <>
              <span className="rq-where">{repoOf(r.url)}</span>
              <span className="rq-at"> · {when}</span>
            </>
          )}
          {sessionName && (
            <button
              type="button"
              className="rq-ses"
              aria-label={t('chrome.requests.openSession', { name: sessionName })}
              data-tip={t('chrome.requests.openSession', { name: sessionName })}
              onClick={onSession}
            >
              <ChatGlyph />
              <span>{sessionName}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
