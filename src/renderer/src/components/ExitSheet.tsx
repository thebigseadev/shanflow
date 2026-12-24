// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { NearLimitSessionRow, QuitFacts, QuitProcess } from '@shared/protocol'
import { useStore } from '../store'
import { ScheduleClock } from './icons'
import { useConfirmKeys } from './lib/overlay/useConfirmKeys'
import { factsLine } from './sidebar/FamilySheets'
import { nextInLine, quitScheduledLine, quitScheduledTip } from './sidebar/schedule-words'
import { ESC } from './lib/keyHint'
import { QuitSessionRow, useFadeMore, useQuitCompaction, useQuitRoster, useQuitRows } from './quit/QuitRows'
import type { QuitRow } from './quit/quit-rows'
import { QuitProcessRow, useQuitProcesses } from './quit/QuitProcessRow'
import { processKey } from './quit/quit-process'
import { getT, useT } from '../i18n'
import { Button } from './controls'


export function quitFactLine(facts: QuitFacts, listed = false): { n: number; what: string }[] {
  if (listed) return []
  const t = getT()
  return [
    { n: facts.running, what: t('chrome.quit.turnsRunning', { count: facts.running }) },
    { n: facts.large, what: t('chrome.quit.largeSessions', { count: facts.large }) }
  ].filter((f) => f.n > 0)
}

function ScheduledRow({ count, next }: { count: number; next?: number | undefined }) {
  const tip = useStore((s) => quitScheduledTip(s.schedules, s.sessions))
  const t = useT()
  return (
    <li className="sch" data-tip={tip}>
      <span className="gl">
        <ScheduleClock className="ck" />
      </span>
      <span className="nm">{quitScheduledLine(count)}</span>
      <span className="sz">{next !== undefined && t('chrome.schedule.next', { when: nextInLine(next) })}</span>
      <span className="acts" />
    </li>
  )
}

export function ExitSheet() {
  const facts = useStore((s) => s.quitSheet)
  return facts && <QuitSheetLoader facts={facts} />
}

function QuitSheetLoader({ facts }: { facts: QuitFacts }) {
  const roster = useQuitRoster()
  const processes = useQuitProcesses()
  return roster && processes && <QuitSheet facts={facts} roster={roster} processes={processes} />
}

function QuitSheet({
  facts,
  roster,
  processes
}: {
  facts: QuitFacts
  roster: readonly NearLimitSessionRow[]
  processes: readonly QuitProcess[]
}) {
  const confirmQuit = useStore((s) => s.confirmQuit)
  const dismiss = useStore((s) => s.dismissQuitSheet)
  const ref = useRef<HTMLDivElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const t = useT()
  useConfirmKeys(ref, true)
  const rows = useQuitRows(roster)
  const fade = useFadeMore()
  const [said, say] = useState('')
  const { outcomes, inflight, compact } = useQuitCompaction(say)
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    if (waiting && !inflight) confirmQuit('quit')
  }, [waiting, inflight])

  const line = quitFactLine(facts, rows.length > 0)
  const sized = rows.some((r) => r.compactable)
  const mixed = rows.some((r) => r.engine !== 'claude')
  const live = (rows.length ? rows.some((r) => r.live && !outcomes[r.sessionId]) : facts.running > 0) || processes.length > 0
  const enterCancels = (e: KeyboardEvent): void => {
    if (e.key !== 'Enter' || (e.target as Element).closest('.q-list')) return
    e.preventDefault()
    dismiss()
  }
  const onCompact = (row: QuitRow, name: string, button: HTMLButtonElement): void => {
    const all = [...button.closest('ul')!.querySelectorAll('button')]
    const li = button.closest('li')!
    if (document.activeElement === button) (all.slice(all.indexOf(button) + 1).find((b) => !li.contains(b)) ?? cancel.current!).focus()
    void compact(row, name)
  }
  const quit = (): void => (inflight && !waiting ? setWaiting(true) : confirmQuit('quit'))
  return (
    <div className="exit-scrim" onMouseDown={(e) => e.target === e.currentTarget && dismiss()}>
      <div
        ref={ref}
        className="sheet q"
        role="alertdialog"
        aria-modal="true"
        aria-label={t('chrome.quit.label')}
        onKeyDown={enterCancels}
      >
        <div className="sheet-head">
          <b>{t('chrome.quit.head')}</b>
        </div>
        {line.length > 0 && <div className="sheet-body">{factsLine(line.map((f) => [f.n, f.what] as const))}</div>}
        {(rows.length > 0 || processes.length > 0 || !!facts.scheduled) && (
          <ul {...fade} className="q-list" aria-label={t('chrome.quit.touches')}>
            {rows.map((row) => (
              <QuitSessionRow
                key={row.sessionId}
                row={row}
                outcome={outcomes[row.sessionId]}
                sized={sized}
                mixed={mixed}
                onCompact={onCompact}
              />
            ))}
            {processes.map((p) => (
              <QuitProcessRow key={processKey(p)} process={p} />
            ))}
            {!!facts.scheduled && <ScheduledRow count={facts.scheduled} next={facts.scheduledNext} />}
          </ul>
        )}
        <div className="sheet-actions">
          <Button variant="default" keys={ESC} ref={cancel} autoFocus onClick={dismiss}>
            {t('common.cancel')}
          </Button>
          {waiting && (
            <span className="q-wait">
              <span className="spin" />
              {t('chrome.quit.whenDone')}
            </span>
          )}
          <Button variant={live ? 'danger' : 'secondary'} onClick={quit}>
            {t(waiting ? 'chrome.quit.now' : 'chrome.quit.quit')}
          </Button>
        </div>
        <div className="vh" aria-live="polite">
          {said}
        </div>
      </div>
    </div>
  )
}
