// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { NearLimitSessionRow, SessionStatus } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/codex'
import { useStore } from '../../store'
import type { State } from '../../store/types'
import { sessionStatus, shownStatuses } from '../../store/session-status'
import { EngineMark } from '../engines/EngineMark'
import { StatusGlyph } from '../lib/StatusGlyph'
import { effectiveStatus, liveBackgroundTaskIds, rosterGlyph } from '../lib/presence'
import { nearLimitSessionState } from '../lib/near-limit'
import { quitCompactTip, quitListed, quitRoster, quitRow, quitSize, type QuitRow } from './quit-rows'
import { trace } from '../lib/trace'
import { tokensLabel } from '../titlebar/context-readout'
import type { MessageKey } from '@shared/i18n'
import { getT, useT } from '../../i18n'
import { Button } from '../controls'

const log = trace('quit')

export type QuitOutcome = 'stopping' | 'compacting' | 'compacted' | 'refused'

const DONE: ReadonlySet<QuitOutcome> = new Set(['compacted', 'refused'])

export function useQuitRoster(): readonly NearLimitSessionRow[] | null {
  const load = useStore((s) => s.loadNearLimitSessions)
  const [roster, setRoster] = useState<readonly NearLimitSessionRow[] | null>(null)
  useEffect(() => {
    void load()
      .catch((e: unknown) => log.error('quit roster failed', e))
      .finally(() => {
        const s = useStore.getState()
        setRoster(quitRoster(s.nearLimitSessions, [...s.sessions, ...s.archivedSessions], { ...s, statuses: shownStatuses(s) }))
      })
  }, [load])
  return roster
}

export function useQuitRows(roster: readonly NearLimitSessionRow[]): QuitRow[] {
  const statuses = useStore(shownStatuses)
  const tasks = useStore((s) => s.tasks)
  const queueView = useStore((s) => s.queueView)
  const rows = roster.map((r) => quitRow(r, { statuses, tasks, queueView }))
  const [order] = useState(() => quitListed(rows))
  const byId = new Map(rows.map((r) => [r.sessionId, r]))
  return order.flatMap((id) => byId.get(id) ?? [])
}

export function useFadeMore() {
  const ref = useRef<HTMLUListElement>(null)
  const fade = (): void => {
    const l = ref.current
    if (l) l.classList.toggle('more', l.scrollTop + l.clientHeight < l.scrollHeight - 2)
  }
  useEffect(fade)
  return { ref, onScroll: fade }
}

const BUSY: ReadonlySet<SessionStatus> = new Set(['running', 'awaiting-input', 'awaiting-permission'])
const busy = (s: State, id: string): boolean => BUSY.has(sessionStatus(s, id) ?? 'idle')
const until = (met: (s: State) => boolean): Promise<void> =>
  new Promise((resolve) => {
    if (met(useStore.getState())) return resolve()
    const off = useStore.subscribe((s) => {
      if (!met(s)) return
      off()
      resolve()
    })
  })
const settled = (id: string): Promise<void> => until((s) => !busy(s, id))

const STOP_WAIT_MS = 5_000
const atMost = (ms: number, work: Promise<void>): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    void work.finally(() => {
      clearTimeout(timer)
      resolve()
    })
  })

async function endWork(id: string): Promise<void> {
  await useStore.getState().stopForPlanLimit(id)
  for (const taskId of liveBackgroundTaskIds(useStore.getState().tasks[id]))
    window.api.stopTask(id, taskId).catch((e: unknown) => log.error('compact: a task was not ended', e))
  await until((s) => liveBackgroundTaskIds(s.tasks[id]).length === 0)
}

export function useQuitCompaction(say: (text: string) => void) {
  const [outcomes, setOutcomes] = useState<Record<string, QuitOutcome>>({})
  const compact = async (row: QuitRow, name: string): Promise<void> => {
    const id = row.sessionId
    const mark = (o: QuitOutcome): void => setOutcomes((m) => ({ ...m, [id]: o }))
    const store = useStore.getState()
    const trusted = store.sessionTrusted(id)
    if (trusted !== true && !(await trusted)) return
    if (row.live) {
      mark('stopping')
      await atMost(STOP_WAIT_MS, endWork(id))
      await settled(id)
    }
    mark('compacting')
    const before = useStore.getState().lastCompaction[id]
    await store.compact(id)
    await settled(id)
    const compacted = useStore.getState().lastCompaction[id] !== before
    mark(compacted ? 'compacted' : 'refused')
    say(getT()(compacted ? 'chrome.quit.outcomeCompacted' : 'chrome.quit.outcomeRefused', { name }))
  }
  const inflight = Object.values(outcomes).some((o) => !DONE.has(o))
  return { outcomes, inflight, compact }
}

interface RowProps {
  row: QuitRow
  outcome: QuitOutcome | undefined
  sized: boolean
  mixed: boolean
  onCompact: (row: QuitRow, name: string, button: HTMLButtonElement) => void
}

function useRowName(row: QuitRow, mixed: boolean): { name: string; tip: string } {
  const session = useStore((s) => s.sessions.find((x) => x.id === row.sessionId) ?? s.archivedSessions.find((x) => x.id === row.sessionId))
  const project = useStore((s) => s.projects.find((p) => p.id === session?.projectId))
  const now = Date.now()
  const state = nearLimitSessionState(row, session?.lastActiveAt ?? now, now)
  const where = project ? `${state} — ${project.name}` : state
  return { name: session?.title || getT()('chrome.untitledSession'), tip: mixed ? `${where} · ${ENGINE_NAME[row.engine]}` : where }
}

const OUTCOME_WORDS: Record<QuitOutcome, MessageKey> = {
  stopping: 'chrome.quit.stopping',
  compacting: 'chrome.quit.compacting',
  compacted: 'chrome.quit.compacted',
  refused: 'chrome.quit.refused'
}

function RowAnswer({ row, name, outcome, onCompact }: Omit<RowProps, 'sized' | 'mixed'> & { name: string }) {
  const t = useT()
  if (outcome)
    return (
      <span className="res">
        {!DONE.has(outcome) && <span className="spin" />}
        {t(OUTCOME_WORDS[outcome])}
      </span>
    )
  return (
    row.compactable && (
      <Button
        small
        className={row.live ? 'stops' : undefined}
        aria-label={t('chrome.quit.compactName', { name })}
        data-tip={quitCompactTip(row)}
        onClick={(e) => onCompact(row, name, e.currentTarget)}
      >
        {t('chrome.quit.compact')}
      </Button>
    )
  )
}

export function QuitSessionRow({ row, outcome, sized, mixed, onCompact }: RowProps) {
  const id = row.sessionId
  const { name, tip } = useRowName(row, mixed)
  const glyph = useStore((s) =>
    rosterGlyph(effectiveStatus(sessionStatus(s, id) ?? 'idle', s.tasks[id]), false, s.offline[id] ?? false)
  )
  const size = sized && row.tokens !== undefined ? quitSize(row.tokens) : undefined
  const t = useT()
  return (
    <li data-id={id}>
      <span className="gl">
        <StatusGlyph glyph={glyph} />
      </span>
      <span className="nm" data-tip={tip}>
        <span className="nm-t">{name}</span>
        {mixed && <EngineMark engine={row.engine} className="eng" />}
      </span>
      {size && (
        <span className={`sz${row.compactable && outcome !== 'compacted' ? ' hot' : ''}`} data-tip={tokensLabel(t, row.tokens ?? 0, quitSize)}>
          {size}
        </span>
      )}
      <span className="acts">
        <RowAnswer row={row} name={name} outcome={outcome} onCompact={onCompact} />
      </span>
    </li>
  )
}
