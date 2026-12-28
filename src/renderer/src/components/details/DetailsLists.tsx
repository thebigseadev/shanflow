// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type ReactNode } from 'react'
import type { ScheduleView, Session } from '@shared/protocol'
import { useStore } from '../../store'
import { repeatsOf, taskOfRun } from '../../store/schedule-selectors'
import { ScheduleClock } from '../icons'
import { CapCard } from '../composer/CapList'
import { HEALTH_LINE, McpPanel, detailOf } from '../composer/McpPanel'
import { pluginOf } from '../mcp/McpServerState'
import type { McpHealth, SessionMcp } from '../composer/useSessionMcp'
import { STATE_TEXT } from '../mcp/mcp-list-copy'
import type { RowSignIns } from '../mcp/useRowSignIns'
import { withSignIn } from './mcp-sign-in-row'
import { nextInLine } from '../sidebar/schedule-words'
import { whenPhrase } from '../schedules/when-phrase'
import { RepeatSection, TaskSection } from '../titlebar/ScheduleChip'
import { getT, useT } from '../../i18n'

export interface OpenCtl {
  isOpen(key: string): boolean
  toggle(key: string, anchor: HTMLElement): void
}

const SHOWN = 4

export type RowHealth = McpHealth | 'unknown'

export interface McpRow {
  name: string
  label: string
  health?: RowHealth
  tip?: string | undefined
  end?: ReactNode
  line2?: ReactNode
}

const rank = (h: RowHealth | undefined): number => (h === 'fail' || h === 'auth' ? 0 : h === 'ok' ? 1 : 2)

function Health({ h }: { h: RowHealth }) {
  const t = useT()
  if (h === 'unknown') return <span className="q">{t('chrome.details.unknown')}</span>
  if (h === 'fail' || h === 'auth')
    return (
      <>
        <span className="bad">{h === 'fail' ? t('chrome.details.failed') : STATE_TEXT['needs-auth']}</span>
        <span className="dot fail" />
      </>
    )
  return <span className={h === 'ok' ? 'dot ok' : 'dot'} />
}

export function claudeRows(mcp: SessionMcp, signIns: RowSignIns): McpRow[] {
  const t = getT()
  return mcp.servers.flatMap((s) => {
    const h = mcp.health(s)
    if (!h) return []
    const why = h === 'fail' ? mcp.reason(s) : undefined
    const row = { name: s.name, label: pluginOf(s).name, health: h, tip: why ? t('chrome.details.failedWhy', { why }) : HEALTH_LINE[h] }
    return [withSignIn(row, s, signIns, 'claude.ai')]
  })
}

export function McpSection({ rows, ctl, onEdit }: { rows: McpRow[]; ctl: OpenCtl; onEdit?: () => void }) {
  const [more, setMore] = useState(false)
  const on = [...rows].sort((a, b) => rank(a.health) - rank(b.health))
  const folds = on.length > SHOWN + 1
  const t = useT()
  return (
    <section className="dtl-sec">
      <div className="dtl-sh">
        {t('chrome.details.mcp')}
        <button
          type="button"
          className="act"
          aria-haspopup="dialog"
          aria-expanded={ctl.isOpen('mcp')}
          data-tip={t('chrome.details.editMcp')}
          onClick={(e) => (onEdit ? onEdit() : ctl.toggle('mcp', e.currentTarget))}
        >
          {t('common.edit')}
        </button>
      </div>
      {(folds && !more ? on.slice(0, SHOWN) : on).map((s) => (
        <div key={s.name} className="dtl-cnw">
          <button
            type="button"
            className="dtl-row dtl-cn"
            aria-haspopup="dialog"
            aria-expanded={ctl.isOpen(`card:${s.name}`)}
            data-tip={s.tip}
            onClick={(e) => ctl.toggle(`card:${s.name}`, e.currentTarget)}
          >
            <span className="tile">{s.label[0]!.toUpperCase()}</span>
            <span className="t">{s.label}</span>
            {(s.end || s.health) && <span className="end">{s.end ?? <Health h={s.health!} />}</span>}
          </button>
          {s.line2 && <div className="dtl-l2">{s.line2}</div>}
        </div>
      ))}
      {on.length === 0 && <div className="dtl-none">{t('chrome.details.noneOn')}</div>}
      {folds && (
        <button type="button" className="dtl-more" onClick={() => setMore(!more)}>
          {more ? t('common.showLess') : t('chrome.details.showNMore', { n: on.length - SHOWN })}
        </button>
      )}
    </section>
  )
}

export function McpPop({ mcp, close }: { mcp: SessionMcp; close: () => void }) {
  const openPlugins = useStore((s) => s.openPlugins)
  return (
    <McpPanel
      mcp={mcp}
      onManage={(focus) => {
        close()
        mcp.openManager(focus)
      }}
      onPlugin={(target) => {
        close()
        openPlugins(target)
      }}
    />
  )
}

export function CardPop({ mcp, name }: { mcp: SessionMcp; name: string }) {
  const openPlugins = useStore((s) => s.openPlugins)
  const s = mcp.servers.find((x) => x.name === name)
  return s ? (
    <div className="add-panel">
      <CapCard detail={detailOf(s, mcp, openPlugins)} top={0} />
    </div>
  ) : null
}

interface SchedRow {
  view: ScheduleView
  task: boolean
}

function scheduleRows(schedules: ScheduleView[], session: Session): SchedRow[] {
  const task = taskOfRun(schedules, session)
  return [...repeatsOf(schedules, session.id).map((view) => ({ view, task: false })), ...(task ? [{ view: task, task: true }] : [])]
}

export function SchedulesSection({ session, ctl }: { session: Session; ctl: OpenCtl }) {
  const schedules = useStore((s) => s.schedules)
  const rows = scheduleRows(schedules, session)
  const t = useT()
  if (rows.length === 0) return null
  return (
    <section className="dtl-sec">
      <div className="dtl-sh">{t('chrome.details.schedules')}</div>
      {rows.map(({ view, task }) => (
        <button
          key={view.id}
          type="button"
          className="dtl-row"
          aria-haspopup="dialog"
          aria-expanded={ctl.isOpen(`sch:${view.id}`)}
          onClick={(e) => ctl.toggle(`sch:${view.id}`, e.currentTarget)}
        >
          <ScheduleClock className="g" />
          <span className="t">{task ? view.name : whenPhrase(view.when)}</span>
          <span className="end">
            {!view.enabled ? <span className="q">{t('chrome.details.paused')}</span> : view.nextFireAt !== null && t('chrome.schedule.next', { when: nextInLine(view.nextFireAt) })}
          </span>
        </button>
      ))}
    </section>
  )
}

export function SchedulePop({ session, id, close }: { session: Session; id: string; close: () => void }) {
  const schedules = useStore((s) => s.schedules)
  const row = scheduleRows(schedules, session).find((r) => r.view.id === id)
  const t = useT()
  if (!row) return null
  return (
    <div className="sched-pop" role="dialog" aria-label={t('chrome.details.schedule')}>
      {row.task ? <TaskSection task={row.view} close={close} /> : <RepeatSection repeat={row.view} close={close} />}
    </div>
  )
}
