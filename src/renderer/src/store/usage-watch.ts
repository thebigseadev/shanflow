// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { UsageDimValue } from '@shared/protocol'
import { usage } from '../usage'
import { shownPanel, type ShownAt } from './dock-visibility'
import type { PanelFacet } from './surface-types'
import type { State } from './types'

type WatchState = Parameters<typeof shownPanel>[0] & Pick<State, 'settingsOpen' | 'commandPalette' | 'keepAwake' | 'railAuto' | 'railFolded'>

const PANEL: Partial<Record<PanelFacet, UsageDimValue<'panel'>>> = {
  changes: 'changes',
  files: 'files',
  terminal: 'terminal',
  browser: 'browser',
  details: 'details',
  tasks: 'background-tasks',
  board: 'board',
  sessionMap: 'session-map'
}
const AT: Record<ShownAt, UsageDimValue<'placement'>> = { full: 'full', float: 'float', dock: 'docked' }
const INSIGHTS: ReadonlySet<State['view']> = new Set(['dashboard', 'usage'])

function countPanel(was: WatchState, now: WatchState): void {
  const before = shownPanel(was)
  const after = shownPanel(now)
  if (!after || (after.facet === before?.facet && after.at === before.at)) return
  const panel = PANEL[after.facet]
  if (panel) usage.count('panel.opened', { panel, placement: AT[after.at] })
}

function countPages(was: WatchState, now: WatchState): void {
  if (INSIGHTS.has(now.view) && !INSIGHTS.has(was.view)) usage.count('panel.opened', { panel: 'insights' })
  if (now.view === 'schedules' && was.view !== 'schedules') usage.count('panel.opened', { panel: 'scheduled-tasks' })
  if (now.settingsOpen && !was.settingsOpen) usage.count('panel.opened', { panel: 'settings' })
  if (now.commandPalette && !was.commandPalette) usage.count('panel.opened', { panel: 'palette' })
  if (Object.keys(now.keepAwake).length > Object.keys(was.keepAwake).length) usage.count('keepAwake.enabled')
}

export function bindUsageWatch(store: { getState(): WatchState; subscribe(fn: (s: WatchState) => void): () => void }): void {
  let was = store.getState()
  usage.count('rail.mode', { show: was.railAuto ? 'hover' : 'always', labels: was.railFolded ? 'icons' : 'names' })
  let switching = false
  store.subscribe((now) => {
    if (now === was) return
    if (now.activeId !== was.activeId) {
      switching = true
      queueMicrotask(() => (switching = false))
    }
    if (!switching) countPanel(was, now)
    countPages(was, now)
    was = now
  })
}
