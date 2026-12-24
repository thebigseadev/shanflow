// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionStatus } from '@shared/protocol'
import { SEND_ASK, startAsk } from '@shared/nesting'
import { getT } from '../../i18n'
import type { SessionTask, ThreadItem } from '../../store/types'

export { liveVerb } from './actionVerb'

export function tasksActive(tasks: Record<string, SessionTask> | undefined): boolean {
  return !!tasks && Object.values(tasks).some((t) => t.status === 'running' || t.status === 'pending')
}

export function liveBackgroundTaskIds(tasks: Record<string, SessionTask> = {}): string[] {
  return Object.keys(tasks).filter((id) => {
    const { status, isBackgrounded } = tasks[id]!
    return (status === 'running' || status === 'pending') && isBackgrounded
  })
}

export function liveBackgroundTasks(tasks: Record<string, SessionTask> | undefined): number {
  return liveBackgroundTaskIds(tasks).length
}

export function stopBackgroundShown(
  tasks: Record<string, SessionTask> | undefined,
  localRunning: boolean
): boolean {
  return !localRunning && tasksActive(tasks)
}

export function effectiveStatus(
  status: SessionStatus,
  tasks: Record<string, SessionTask> | undefined
): SessionStatus {
  return status === 'idle' && tasksActive(tasks) ? 'running' : status
}

export function dotClass(status: SessionStatus): string {
  switch (status) {
    case 'running':
      return 'run'
    case 'awaiting-permission':
    case 'awaiting-input':
      return 'wait'
    case 'stopped':
      return 'halt'
    case 'error':
      return 'error'
    default:
      return 'idle'
  }
}

type StartGate = Extract<ThreadItem, { role: 'startGate' }>

const undecided = (gate: StartGate): number => gate.tasks.filter((t) => gate.decided[t.index] === undefined).length

const scheduleAsk = (): string => getT()('chrome.presence.scheduleAsk')

function askOf(it: ThreadItem): string | undefined {
  switch (it.role) {
    case 'startGate':
      return it.status === 'pending' ? startAsk(undecided(it)) : undefined
    case 'confirm':
    case 'disambiguate':
      return it.status === 'pending' ? SEND_ASK : undefined
    case 'scheduleGate':
      return it.status === 'pending' ? scheduleAsk() : undefined
    default:
      return undefined
  }
}

export function cardAsk(items: readonly ThreadItem[] | undefined): string | undefined {
  let ask: string | undefined
  for (const it of items ?? []) {
    if (it.role === 'permission' && it.status === 'pending') return undefined
    ask ??= askOf(it)
  }
  return ask
}

export function sessionAsk(status: SessionStatus | undefined, items: readonly ThreadItem[] | undefined): string | undefined {
  return status === 'awaiting-permission' ? cardAsk(items) : undefined
}

export function sessionAsks(
  statuses: Record<string, SessionStatus>,
  threads: Record<string, ThreadItem[]>
): Record<string, string> {
  const asks: Record<string, string> = {}
  for (const id in statuses) {
    const ask = sessionAsk(statuses[id], threads[id])
    if (ask) asks[id] = ask
  }
  return asks
}

export type RosterGlyph = 'run' | 'perm' | 'ask' | 'halt' | 'error' | 'done' | 'idle'

export function rosterGlyph(status: SessionStatus, unseen: boolean, offline = false): RosterGlyph {
  switch (status) {
    case 'running':
      return 'run'
    case 'awaiting-permission':
      return 'perm'
    case 'awaiting-input':
      return 'ask'
    case 'stopped':
      return 'halt'
    case 'error':
      return 'error'
    default:
      return unseen && !offline ? 'done' : 'idle'
  }
}

export function statusVerb(status: SessionStatus, unseen: boolean, offline = false, ask?: string): string | null {
  const t = getT()
  switch (status) {
    case 'awaiting-permission':
      return t('chrome.presence.needsYou', { need: ask ?? t('chrome.presence.permission') })
    case 'awaiting-input':
      return t('chrome.presence.needsQuestion')
    case 'stopped':
      return t('chrome.presence.stopped')
    case 'error':
      return t('chrome.presence.error')
    default:
      if (offline) return t('chrome.presence.offline')
      return status === 'idle' && unseen ? t('chrome.presence.finishedUnseen') : null
  }
}

export const waitsOnYou = (status: SessionStatus | undefined): boolean =>
  status === 'awaiting-permission' || status === 'awaiting-input'

export function needLabel(status: SessionStatus | undefined, ask?: string): string | null {
  switch (status) {
    case 'awaiting-permission':
      return ask ?? getT()('chrome.presence.permission')
    case 'awaiting-input':
      return getT()('chrome.presence.question')
    case 'stopped':
      return getT()('chrome.presence.stoppedLower')
    case 'error':
      return getT()('chrome.presence.errorLower')
    default:
      return null
  }
}
