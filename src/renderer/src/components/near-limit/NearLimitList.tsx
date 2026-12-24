// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AgentEngine, SessionStatus } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { useStore } from '../../store'
import { sessionStatus } from '../../store/session-status'
import { EngineMark } from '../engines/EngineMark'
import { StatusGlyph } from '../lib/StatusGlyph'
import { Facts } from '../lib/FactDot'
import { rosterGlyph, type RosterGlyph } from '../lib/presence'
import { nearLimitSessionState, nearLimitStopped, nearLimitStopTip, type NearLimitListing, type NearLimitRow } from '../lib/near-limit'
import { getT, useT } from '../../i18n'
import { Button } from '../controls'

interface ListProps {
  rows: NearLimitListing[]
  stopped: ReadonlySet<string>
  onStop: (row: NearLimitRow, button: HTMLButtonElement) => void
  onOutcome: (text: string) => void
  now: number
  engine: AgentEngine | undefined
}

export function NearLimitList(props: ListProps) {
  const ref = useRef<HTMLUListElement>(null)
  const [more, setMore] = useState(false)
  const t = useT()
  const measure = (): void => {
    const el = ref.current
    if (el) setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 2)
  }
  useLayoutEffect(measure, [props.rows.length])

  if (props.rows.length === 0) return null
  return (
    <ul ref={ref} className={`nl-sess${more ? ' more' : ''}`} aria-label={t('chrome.nl.liveSessions')} onScroll={measure}>
      {props.rows.map((row, i) => (
        <Fragment key={row.sessionId}>
          {row.cold && !props.rows[i - 1]?.cold && (
            <li className="grp" data-tip={t('chrome.nl.cheaperToWait')}>
              {t('chrome.nl.cold')}
            </li>
          )}
          <NearLimitListRow row={row} {...props} />
        </Fragment>
      ))}
    </ul>
  )
}

function useRowSession(
  row: NearLimitListing,
  now: number,
  engine: AgentEngine | undefined
): { name: string; tip: string; glyph: RosterGlyph } {
  const id = row.sessionId
  const session = useStore((s) => s.sessions.find((x) => x.id === id) ?? s.archivedSessions.find((x) => x.id === id))
  const project = useStore((s) => s.projects.find((p) => p.id === session?.projectId))
  const fallback: SessionStatus = session?.status ?? 'idle'
  const glyph = useStore((s) => {
    const status = sessionStatus(s, id) ?? fallback
    return rosterGlyph(status === 'idle' && row.tasks > 0 ? 'running' : status, s.unseen[id] ?? false, s.offline[id] ?? false)
  })
  const state = nearLimitSessionState(row, session?.lastActiveAt ?? now, now)
  const where = project ? `${state} — ${project.name}` : state
  return { name: session?.title || getT()('chrome.untitledSession'), tip: engine ? `${where} · ${ENGINE_NAME[engine]}` : where, glyph }
}

function RowName({ name, engine }: { name: string; engine: AgentEngine | undefined }) {
  if (!engine) return name
  return (
    <>
      <span className="nm-t">{name}</span>
      <EngineMark engine={engine} className="nl-eng" />
    </>
  )
}

function NearLimitListRow({ row, stopped, onStop, onOutcome, now, engine }: ListProps & { row: NearLimitListing }) {
  const { name, tip, glyph } = useRowSession(row, now, engine)
  const [settled, setSettled] = useState(false)
  const t = useT()
  const stopping = stopped.has(row.sessionId) && !settled
  if (stopping && !row.live) setSettled(true)
  useEffect(() => {
    if (settled) onOutcome(getT()('chrome.nl.outcomeStopped', { name }))
  }, [settled])

  const stop = (button: HTMLButtonElement): void => {
    setSettled(false)
    onStop(row, button)
  }
  return (
    <li className={row.cold ? 'cold' : undefined}>
      <span className="gl">
        <StatusGlyph glyph={glyph} />
      </span>
      <span className={`nm${engine ? ' eng' : ''}`} data-tip={tip}>
        <RowName name={name} engine={engine} />
      </span>
      <span className="acts">
        {stopping || (settled && !row.live) ? (
          <StopOutcome held={row.held} settled={settled} />
        ) : (
          row.live &&
          row.actions.includes('stop') && (
            <Button
              small
              className="stops"
              aria-label={t('chrome.nl.stopName', { name })}
              data-tip={nearLimitStopTip(row)}
              onClick={(e) => stop(e.currentTarget)}
            >
              {t('common.stop')}
            </Button>
          )
        )}
      </span>
    </li>
  )
}

function StopOutcome({ held, settled }: { held: number; settled: boolean }) {
  const t = useT()
  if (!settled)
    return (
      <span className="res">
        <span className="spin" />
        {t('chrome.quit.stopping')}
      </span>
    )
  const { words, tip } = nearLimitStopped(held)
  return (
    <span className="res" data-tip={tip || undefined}>
      <span>
        <Facts text={words} />
      </span>
    </span>
  )
}
