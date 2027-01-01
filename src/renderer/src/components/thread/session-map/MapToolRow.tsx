// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { memo, useState, type ReactNode } from 'react'
import { parseMapCall } from '@shared/session-map/map-call-text'
import { OkTick, ToolMark } from '../../icons'
import { useStore } from '../../../store'
import { useT } from '../../../i18n'
import { activateProps } from '../../lib/activate'
import { FoldChevron } from '../actions/FoldChevron'
import { FailMark } from '../actions/StatusMarks'
import { LivePhrase, VerbTarget } from '../actions/VerbTarget'
import { useOpenSteps, useThreadSession } from '../thread-engine'
import type { ActionItem } from '../units'
import { MapCallDetail } from './MapChangeList'
import { mapRowOpens, mapRowTarget, type MapUpdateFacts } from './map-row-lines'
import { readWords, updateWords } from './map-row-words'

function MapRow({ item, children }: { item: ActionItem; children: ReactNode }) {
  return (
    <div className="act smt-row">
      <div className="act-h">
        <ToolMark kind={item.card.kind} tool={item.card.tool} />
        {children}
      </div>
    </div>
  )
}

const Done = ({ children }: { children: ReactNode }) => (
  <>
    <span className="act-target smt-line">{children}</span>
    <span className="act-status">
      <OkTick />
    </span>
  </>
)

function ShowLink({ changes }: Pick<MapUpdateFacts, 'changes'>) {
  const t = useT()
  const sessionId = useThreadSession()
  const show = (): void => {
    const { sessions, showSessionMap } = useStore.getState()
    showSessionMap(mapRowTarget(changes, sessions.find((s) => s.id === sessionId)?.title ?? ''))
  }
  return (
    <span className="smt-show" data-tip={t('session-map.row.showTip')} {...activateProps(show, 'button')}>
      {t('session-map.row.show')}
    </span>
  )
}

function UpdateRow({ item, facts }: { item: ActionItem; facts: MapUpdateFacts }) {
  const t = useT()
  const openSteps = useOpenSteps()
  const [open, setOpen] = useState(() => openSteps?.get(item.id) ?? false)
  const opens = mapRowOpens(facts)
  const toggle = (): void => {
    openSteps?.set(item.id, !open)
    setOpen(!open)
  }
  return (
    <div className={`act smt-row${open ? ' open' : ''}`}>
      <div className={`act-h${opens ? ' expandable' : ''}`} onClick={opens ? toggle : undefined}>
        <ToolMark kind={item.card.kind} tool={item.card.tool} />
        <Done>
          {updateWords(t, facts)}
          {facts.changes.length > 0 && <ShowLink changes={facts.changes} />}
        </Done>
        {opens && (
          <FoldChevron open={open} label={t(open ? 'thread.action.hideDetails' : 'thread.action.showDetails')} chevClass="act-chev" onToggle={toggle} />
        )}
      </div>
      {open && <MapCallDetail facts={facts} />}
    </div>
  )
}

export const MapToolRow = memo(function MapToolRow({ item }: { item: ActionItem }) {
  const t = useT()
  const { card, output } = item
  if (card.status === 'running')
    return (
      <MapRow item={item}>
        <LivePhrase verb={t('session-map.title')} anchor={false} text={card.subtitle} />
      </MapRow>
    )
  const facts = card.status === 'error' ? undefined : parseMapCall(output)
  if (facts?.call === 'update') return <UpdateRow item={item} facts={facts} />
  return (
    <MapRow item={item}>
      {facts ? (
        <Done>{readWords(t, facts)}</Done>
      ) : (
        <>
          <VerbTarget verb={t('session-map.title')} text={card.subtitle} />
          <FailMark output={output || card.resultLabel || ''} />
        </>
      )}
    </MapRow>
  )
})
