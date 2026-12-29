// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { useStore } from './store'
import { turnRunning } from './store/session-status'
import type { BrowserZoomStep } from '@shared/protocol'
import { fromDomEvent } from '@shared/shortcuts/chord'
import { escBeforeSurfaces, escToComposer } from './components/lib/composerRecovery'
import { installEscTail } from './components/lib/overlay/escape'
import { trace } from './components/lib/trace'
import { stepZoom } from './fontScale'
import { RAIL_ORDER, activateRail, type RailTarget } from './rail'
import { browserBindings, zoomFocusedPage } from './components/browser/browserKeys'
import { openRecent } from './components/titlebar/recent-roster'
import { openPanelSwitcher } from './components/lib/placement/panelSwitcher'
import { focusShownTerminal } from './components/dock/terminal/termFocus'
import { goToWaiting, lastSession, renameActive, revealSession, stepWorkspace } from './session-nav'
import { canStepPlace, stepPlace } from './place-nav'
import { cmdWBlocked, overlayAbove, topCmdWSurface } from './store/surface-ladder'
import type { PaletteScope } from './store/slices/shell'
import { findAside, waitingLookup } from './store/aside-model'
import { asideOpen } from './store/aside-selectors'
import { KeyRouter, commandFor, type Binding, type Bindings } from './shortcuts/router'
import { regionBindings } from './shortcuts/regions'
import { findBindings } from './shortcuts/find'
import { pillBindings } from './components/composer/pill-bindings'
import { menuBindings } from './shortcuts/menu-bindings'
import { modalAllows } from './shortcuts/modal-gate'
import { openWorkflow } from './components/composer/app-commands'
import { enterByKey, installPanelMemory, newInPanel } from './shortcuts/newInPanel'
import { newPageIn } from './components/browser/newPage'
import { paletteProject } from './components/palette/sources'
import { getT } from './i18n'

const log = trace('app')

export type AppState = ReturnType<typeof useStore.getState>

function closed(e: KeyboardEvent, action: string, close: () => void): true {
  e.preventDefault()
  log('chord', { chord: 'Esc', action })
  close()
  return true
}

export const escLadder: Array<(s: AppState, e: KeyboardEvent) => boolean> = [
  (s, e) => !!s.quitSheet && closed(e, 'dismissQuitSheet', s.dismissQuitSheet),
  (s, e) => !!s.glance && !s.commandPalette && closed(e, 'closeGlance', s.closeGlance),
  (s, e) => s.commandPalette && closed(e, 'closeCommandPalette', s.closeCommandPalette),
  (s, e) => !!s.magnify && closed(e, 'closeMagnify', s.closeMagnify),
  (s, e) => s.settingsOpen && closed(e, 'closeSettings', s.closeSettings),
  (s, e) => {
    const sid = s.activeId
    const st = sid ? s.asides[sid] : undefined
    if (!sid || !st || !asideOpen(s)) return false
    const card = st.page.at === 'aside' ? waitingLookup(findAside(st, st.page.id)) : undefined
    if (card) return closed(e, 'declineAsideLookup', () => s.answerAsideLookup(sid, card.id, 'deny'))
    if (st.page.at === 'new' && !st.draft.trim() && st.list.length) return closed(e, 'leaveNewAside', s.leaveNewAside)
    return closed(e, 'toggleAsides', s.toggleAsides)
  },
  (s, e) => !!s.rowSel && closed(e, 'clearRowSel', () => s.setRowSel(null)),
  (s, e) => s.agentStack.length > 0 && closed(e, 'popAgent', () => s.popAgentTo(s.agentStack.length - 2)),
  (s, e) => s.tmOn && !s.reviewDocked && !s.reviewFull && !s.reviewFloat && closed(e, 'leaveTm', s.leaveTm)
]

const inSession = (s: AppState): boolean => s.view === 'session'

const railKey = (id: RailTarget): Binding<AppState> => ({
  ...(id === 'files' ? {} : { when: inSession }),
  run: (s) => {
    if (id === 'terminal' && focusShownTerminal(s)) return
    if (id === 'browser') s.focusBrowserAddress()
    else activateRail(s, id)
    enterByKey(id)
  }
})

const railSlot = (n: number): [string, Binding<AppState>] => [
  `rail.slot${n}`,
  {
    when: inSession,
    run: (s) => {
      activateRail(s, RAIL_ORDER[n - 1]!)
      enterByKey(RAIL_ORDER[n - 1]!)
    }
  }
]

const zoom = (step: BrowserZoomStep): Binding<AppState> => ({
  run: (s) => {
    if (zoomFocusedPage(s, step)) return
    s.setAppFontScale(stepZoom(s.appFontScale, step === 'reset' ? 0 : step === 'in' ? 1 : -1))
  }
})

function newSession(s: AppState): void {
  const pid = s.selectedProjectId ?? s.projects.find((p) => p.workspaceId === s.activeWorkspaceId)?.id
  if (!pid) return void s.addProject()
  s.selectProject(pid)
  s.openNew()
}

const palette = (scope: PaletteScope): Binding<AppState> => ({
  run: (s) => {
    s.openCommandPalette(scope)
    document.querySelector<HTMLInputElement>('.kbar-input')?.select()
  }
})

const searchOnTop = (s: AppState): boolean =>
  s.view === 'history' && !topCmdWSurface(s) && !cmdWBlocked(s) && canStepPlace(s, -1)

function openSearch(s: AppState): void {
  s.openSearch()
  requestAnimationFrame(() => {
    const field = document.querySelector<HTMLInputElement>('.search-field input')
    field?.focus()
    field?.select()
  })
}

export const bindings: Bindings<AppState> = {
  newSession: { run: newSession },
  quickOpen: { run: (s) => (paletteProject(s) ? palette('files').run(s) : s.flashHint(getT()('chrome.nav.noProject'), 2000)) },
  goToSession: palette('sessions'),
  findAction: palette('actions'),
  reviewWindow: {
    when: (s) => inSession(s) && !!s.activeId && !!s.changes[s.activeId]?.files.length,
    run: (s) => void s.openReviewWindow()
  },
  palette: palette('all'),
  shortcuts: { run: (s) => s.openSettings('shortcuts') },
  settings: { run: (s) => s.openSettings() },
  close: { run: (s) => (searchOnTop(s) ? stepPlace(s, -1) : s.closeTopSurface()) },
  sidebar: { run: (s) => s.toggleSidebar() },
  'session.prev': { run: (s) => stepPlace(s, -1, true) },
  'session.next': { run: (s) => stepPlace(s, 1, true) },
  'workspace.prev': { run: (s) => stepWorkspace(s, -1) },
  'workspace.next': { run: (s) => stepWorkspace(s, 1) },
  'session.last': { run: (s, e) => void (openPanelSwitcher(-1) || e?.repeat || lastSession(s)) },
  revealSession: { when: (s) => !overlayAbove(s), run: (s) => revealSession(s) },
  rename: { when: (s) => s.view === 'session' && !!s.activeId, run: renameActive },
  sidePanel: { run: (s) => s.pressSideToggle() },
  ...Object.fromEntries(RAIL_ORDER.map((_, i) => railSlot(i + 1))),
  ...Object.fromEntries((['tasks', ...RAIL_ORDER] as RailTarget[]).map((id) => [`rail.${id}`, railKey(id)])),
  workflow: { when: (s) => inSession(s) && !!s.activeId, run: (s) => openWorkflow(s, s.activeId!) },
  newInPanel: { run: newInPanel },
  board: { when: (s) => !!s.activeId, run: (s) => s.toggleBoardFacet() },
  sessionMap: { when: (s) => !!s.activeId, run: (s) => s.toggleSessionMap() },
  browserNewPage: { when: (s) => !!s.activeId, run: (s) => newPageIn(s, s.activeId!) },
  messages: { when: inSession, run: (s) => s.toggleMessages() },
  searchAll: { run: openSearch },
  insights: { run: (s) => s.openDashboard() },
  scheduled: { run: (s) => s.openSchedules() },
  recent: { run: (s) => void (openPanelSwitcher(1) || openRecent(s.lastSessionId)) },
  attach: { when: (s) => s.view === 'session' || s.view === 'new', run: (s) => s.requestComposer('attach') },
  waiting: { run: goToWaiting },
  asides: {
    run: (s) => {
      s.toggleAsides()
      enterByKey('asides')
    }
  },
  zoomIn: zoom('in'),
  zoomOut: zoom('out'),
  zoomReset: zoom('reset'),
  ...browserBindings,
  ...findBindings,
  ...regionBindings,
  ...pillBindings,
  ...menuBindings,
  dictate: {
    when: (s) => s.view === 'session' || s.view === 'new',
    run: (s, e) => void (e?.repeat || s.requestDictate(document.activeElement?.closest('.aside-foot') ? 'side' : 'main'))
  }
}

export function matchShortcut(e: KeyboardEvent): string | null {
  return commandFor(bindings, fromDomEvent(e)) ?? null
}

const sheetOwnsEsc = (s: AppState): boolean =>
  s.scheduleForm != null || s.wtNaming != null || s.smartRunPopup != null

function routeEscape(e: KeyboardEvent, s: AppState): void {
  for (const rung of escLadder) if (rung(s, e)) return
  if (e.repeat || sheetOwnsEsc(s)) return
  setTimeout(() => {
    if (!e.defaultPrevented) escToComposer(s)
  })
}

const router = new KeyRouter<AppState>({ bindings, state: useStore.getState, escape: routeEscape, gate: modalAllows })

export function dispatchKey(e: KeyboardEvent, s: AppState): void {
  router.dispatch(e, s)
}

function disarmOnLeave(s: AppState): void {
  const id = s.escStopFor
  if (id && (s.activeId !== id || !turnRunning(s, id))) s.disarmEscStop()
}

export function useGlobalShortcuts(): void {
  useEffect(() => {
    const uninstall = router.install()
    const uninstallTail = installEscTail((e) => escBeforeSurfaces(e))
    const uninstallPanels = installPanelMemory()
    const unsub = useStore.subscribe(disarmOnLeave)
    return () => {
      uninstall()
      uninstallTail()
      uninstallPanels()
      unsub()
    }
  }, [])
}
