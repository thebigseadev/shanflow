// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import type { NestRecord } from '@shared/protocol'
import { formatClock } from '@shared/schedule-time'
import { absoluteTime, type ThreadItem } from '../../../store'
import { NestUp } from '../../icons'
import { FactDot } from '../../lib/FactDot'
import { SessionName } from '../SessionName'
import { ScheduleNoteRow } from './ScheduleNoteRow'
import { getT } from '../../../i18n'
import { richT } from '../../../i18n/rich'

type NestRecordItem = Extract<ThreadItem, { role: 'nestRecord' }>

export function NestRecordRow({ item }: { item: NestRecordItem }) {
  const { record } = item
  if (record.kind === 'schedule') return <ScheduleNoteRow note={record.note} at={record.at} />
  return (
    <div className="perm-note nest-rec">
      <NestUp />
      <span className="nr-t">{recordLine(record)}</span>
    </div>
  )
}

function recordLine(record: Exclude<NestRecord, { kind: 'schedule' }>): ReactNode {
  const t = getT()
  if (record.kind === 'report-waits')
    return <span className="wait">{t('thread.nest.reportWaits', { count: record.count })}</span>
  const peer = { peer: <b><SessionName id={record.peerId} title={record.peerTitle} /></b> }
  const time = (
    <span data-tip={absoluteTime(record.at)}>
      <FactDot />
      {formatClock(record.at)}
    </span>
  )
  switch (record.kind) {
    case 'reported':
      return <>{richT(t, 'thread.nest.reported', peer)}{time}</>
    case 'detached-child':
      return (
        <>
          {t('thread.nest.detached')}
          <FactDot />
          {peer.peer}
          <FactDot />
          {t('thread.nest.noLongerReports')}{time}
        </>
      )
    case 'detached-from':
      return <>{richT(t, 'thread.nest.detachedFrom', peer)}{time}</>
  }
}
