// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { Clock, ENGINE_MARK } from '../icons'
import { allUsed, lineTitle, resetText, rowTitle, tightest, type LimitRow } from './limit-rows'

function Bar({ pct }: { pct: number }): React.JSX.Element {
  return (
    <span className="mtr-bar">
      <i style={{ width: `${pct}%` }} />
    </span>
  )
}

interface LineProps {
  meters: LimitRow[]
  note: string[] | undefined
  engine: AgentEngine
  named: boolean
  age: string | undefined
}

export function LimitLine({ meters, note, engine, named, age }: LineProps): React.JSX.Element {
  const Mark = ENGINE_MARK[engine]
  const title = note?.join(' · ') ?? lineTitle(meters)
  return (
    <div
      className="limits-line"
      role={note ? 'status' : undefined}
      data-tip={`${named ? `${ENGINE_NAME[engine]} · ` : ''}${title}${age ? ` · ${age}` : ''}`}
    >
      <Mark className="em" aria-hidden="true" />
      {note ? (
        <span className="limits-note">
          {note.map((part, i) => (
            <span key={i}>{i > 0 ? ` · ${part}` : part}</span>
          ))}
        </span>
      ) : (
        meters.map((row, i) => <LineMeter key={i} row={row} paired={meters.length > 1} ruled={i > 0} />)
      )}
    </div>
  )
}

function LineMeter({ row, paired, ruled }: { row: LimitRow; paired: boolean; ruled: boolean }): React.JSX.Element {
  return (
    <span className={`lm${paired ? ' two' : ''}${row.hot ? ' warn' : ''}`}>
      {ruled && <span className="limits-sep" aria-hidden="true" />}
      <span className="limits-sum num">
        <span className="pct">{row.pct}%</span>
      </span>
      <Bar pct={row.pct} />
      {row.reset !== undefined && <span className="limits-reset num">{resetText(row.reset)}</span>}
    </span>
  )
}

export function ReachedNote({ note }: { note: string[] }): React.JSX.Element {
  const [reached, reset] = note
  return (
    <div className="lnote" role="status">
      <Clock className="limits-ic" />
      <span>
        {reached}
        {reset && ' · '}
        {reset && <span className="lnote-reset">{reset}</span>}
      </span>
    </div>
  )
}

function RowCells({ row }: { row: LimitRow }): React.JSX.Element {
  return (
    <>
      <span className="k">{row.label}</span>
      <Bar pct={row.pct} />
      <span className="pct num">{row.pct}%</span>
      <span className="limits-reset num">{row.reset === undefined ? '–' : resetText(row.reset)}</span>
    </>
  )
}

const rowClass = (row: LimitRow): string => `lrow${row.hot ? ' warn' : ''}`

export function OwnLimit({ row }: { row: LimitRow }): React.JSX.Element {
  return (
    <div className={rowClass(row)} data-tip={rowTitle(row)}>
      <RowCells row={row} />
    </div>
  )
}

interface EngineLimitProps {
  engine: AgentEngine
  rows: LimitRow[]
  onOpen: () => void
}

export function EngineLimit({ engine, rows, onOpen }: EngineLimitProps): React.JSX.Element {
  const Mark = ENGINE_MARK[engine]
  const row = tightest(rows)
  const title = `${ENGINE_NAME[engine]} — ${allUsed(rows)}`
  return (
    <div
      className={`${rowClass(row)} eng-row`}
      role="button"
      tabIndex={0}
      data-tip={title}
      aria-label={title}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        onOpen()
      }}
    >
      <Mark className="em" aria-hidden="true" />
      <RowCells row={row} />
    </div>
  )
}
