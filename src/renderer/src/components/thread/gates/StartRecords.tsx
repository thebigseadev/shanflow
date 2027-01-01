// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StartRecord } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { parseStartResult } from '@shared/nesting'
import { formatClock } from '@shared/schedule-time'
import { absoluteTime, useStore, type ThreadItem } from '../../../store'
import { NestDown } from '../../icons'
import { SessionName } from '../SessionName'
import { ActionRow } from '../actions/ActionRow'
import { FactDot, Facts } from '../../lib/FactDot'
import type { MessageKey } from '@shared/i18n'
import { useT } from '../../../i18n'

type ActionItem = Extract<ThreadItem, { role: 'action' }>

const VERB: Record<StartRecord['verb'], MessageKey> = {
  started: 'thread.start.started',
  here: 'thread.start.doingHere',
  'not-started': 'thread.start.notStarted'
}

export function StartRecords({ item }: { item: ActionItem }) {
  if (item.card.status === 'running') return null
  const records = parseStartResult(item.output)
  if (!records.length) return <ActionRow item={item} />
  return (
    <>
      {records.map((r) => (
        <StartRecordLine key={r.index} record={r} at={item.sent?.at} />
      ))}
    </>
  )
}

export function StartRecordLine({ record, at }: { record: StartRecord; at?: number | undefined }) {
  const t = useT()
  const started = record.verb === 'started'
  const facts = started && record.engine ? ` · ${ENGINE_NAME[record.engine]} · ${record.access ?? ''}` : ''
  return (
    <div className="perm-note nest-rec">
      <NestDown />
      <span className="nr-t">
        {t(VERB[record.verb])}
        <FactDot />
        <b>{started ? <SessionName id={record.childId} title={record.title} /> : record.title}</b>
        <Facts text={facts} />
        {started && at !== undefined && (
          <span data-tip={absoluteTime(at)}>
            <FactDot />
            {formatClock(at)}
          </span>
        )}
      </span>
      {record.childId && <OpenChild id={record.childId} />}
    </div>
  )
}

function OpenChild({ id }: { id: string }) {
  const t = useT()
  const listed = useStore((s) => s.sessions.some((x) => x.id === id))
  const openSession = useStore((s) => s.openSession)
  if (!listed) return null
  return (
    <button type="button" className="open" onClick={() => void openSession(id)}>
      {t('thread.scheduleNote.open')}
    </button>
  )
}
