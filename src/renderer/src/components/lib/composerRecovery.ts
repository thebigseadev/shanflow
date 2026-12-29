// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { turnRunning } from '../../store/session-status'
import { trace } from './trace'

const log = trace('app')

export function focusComposer(): void {
  document.querySelector<HTMLElement>('.composer-wrap [contenteditable="true"]')?.focus()
}

export function pressStopButton(): void {
  document.querySelector('.composer-wrap .action-btn.stopping')?.animate([{ transform: 'scale(0.92)' }, { transform: 'none' }], 160)
}

export function escToComposer(s = useStore.getState()): void {
  if (s.turnNotices.length) return s.clearTurnNotices()
  focusComposer()
  const id = s.activeId
  if (s.view === 'session' && id && turnRunning(s, id)) s.armEscStop(id)
}

export function escBeforeSurfaces(e: Pick<KeyboardEvent, 'repeat'>, s = useStore.getState()): boolean {
  const id = s.activeId
  if (!e.repeat && s.view === 'session' && id && s.escStopFor === id && turnRunning(s, id)) {
    log('chord', { chord: 'Esc Esc', action: 'interrupt' })
    s.disarmEscStop()
    pressStopButton()
    void s.interrupt(id)
    return true
  }
  if (!s.turnNotices.length) return false
  log('chord', { chord: 'Esc', action: 'clearNotices' })
  s.clearTurnNotices()
  return true
}
