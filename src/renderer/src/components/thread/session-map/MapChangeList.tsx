// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type ReactNode } from 'react'
import type { MessageKey } from '@shared/i18n'
import { useStore } from '../../../store'
import { useT, type T } from '../../../i18n'
import { activateProps } from '../../lib/activate'
import {
  guidelineNotes,
  isGuideline,
  mapRowLines,
  onlyGuideline,
  pairTarget,
  type MapGuidelineChange,
  type MapRowLine,
  type MapRowNote,
  type MapUpdateFacts
} from './map-row-lines'
import { pairWords, whyNotMade } from './map-row-words'

const FIRST_LINES = 10

const DONE: Record<MapRowLine['kind'], MessageKey> = {
  added: 'session-map.list.added',
  marked: 'session-map.list.marked',
  unmarked: 'session-map.list.unmarked',
  guideline_added: 'session-map.list.added',
  guideline_changed: 'session-map.list.changed',
  guideline_removed: 'session-map.list.removed',
  taken_off: 'session-map.list.tookOff',
  not_made: 'session-map.list.notMade'
}

function whatOf(t: T, line: MapRowLine): ReactNode {
  switch (line.kind) {
    case 'added':
      return line.sessions.map((s) => s.name).join(', ')
    case 'marked':
    case 'unmarked':
      return t('session-map.list.asDispatcher', { name: line.session.name })
    case 'taken_off':
      return line.session.name
    case 'not_made':
      return whyNotMade(t, line.notMade)
    default:
      return (
        <>
          {pairWords(t, line)} <span className="smt-said">{line.words}</span>
        </>
      )
  }
}

function noteText(t: T, { said, text }: MapRowNote): string {
  if (said === 'removed') return t('session-map.list.descriptionRemoved')
  return said === 'before' ? t('session-map.list.before', { words: text }) : text
}

function Notes({ change }: { change: MapGuidelineChange }) {
  const t = useT()
  return guidelineNotes(change).map((note, i) => (
    <span key={i} className={note.said === 'before' ? 'smt-before' : 'smt-about'}>
      {noteText(t, note)}
    </span>
  ))
}

function ChangeLine({ line }: { line: MapRowLine }) {
  const t = useT()
  const show = useStore((s) => s.showSessionMap)
  const cells = (
    <>
      <span>{t(DONE[line.kind])}</span>
      <span className="smt-what">{whatOf(t, line)}</span>
      {isGuideline(line) && <Notes change={line} />}
    </>
  )
  if (line.kind !== 'guideline_added' && line.kind !== 'guideline_changed') return <div className="smt-change">{cells}</div>
  return (
    <div className="smt-change" data-tip={t('session-map.row.showTip')} {...activateProps(() => show(pairTarget(line)), 'button')}>
      {cells}
    </div>
  )
}

export function MapCallDetail({ facts }: { facts: MapUpdateFacts }) {
  const only = onlyGuideline(facts)
  if (!only) return <MapChangeList lines={mapRowLines(facts)} />
  return (
    <div className="smt-rest">
      <Notes change={only} />
    </div>
  )
}

function MapChangeList({ lines }: { lines: readonly MapRowLine[] }) {
  const t = useT()
  const [all, setAll] = useState(false)
  const shown = all ? lines : lines.slice(0, FIRST_LINES)
  return (
    <div className="smt-list">
      {shown.map((line, i) => (
        <ChangeLine key={i} line={line} />
      ))}
      {shown.length < lines.length && (
        <button type="button" className="smt-all" onClick={() => setAll(true)}>
          {t('session-map.list.all', { n: lines.length })}
        </button>
      )}
    </div>
  )
}
