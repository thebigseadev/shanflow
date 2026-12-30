// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { State } from '../store/types'
import { useStore } from '../store'
import { terminalsFull } from '../store/term-items'
import { boardOnScreen, browserOnScreen, panelOpen, terminalOnScreen } from '../store/dock-visibility'
import { asideOpen } from '../store/aside-selectors'
import { newPageIn } from '../components/browser/newPage'
import { OPEN_NOTE } from '../components/dock/terminal/openNote'
import { focusShownTerminal } from '../components/dock/terminal/termFocus'
import { getT } from '../i18n'

const TERMINAL = '.term-list-box, .term-detail, .term-col'
const BROWSER = '.brw, webview[data-page]'
const ASIDES = '.asides-panel'
const BOARD = '.board-panel'

type Panel = 'terminal' | 'browser' | 'asides' | 'board'
type PanelState = Pick<State, 'activeId' | 'sessions' | 'terminals' | 'browserPages' | 'createTerminal' | 'flashHint' | 'newBrowserPage' | 'openNewAside'>

function panelOf(el: EventTarget | null): Panel | null {
  if (!(el instanceof Element)) return null
  if (el.closest(TERMINAL)) return 'terminal'
  if (el.closest(BROWSER)) return 'browser'
  if (el.closest(BOARD)) return 'board'
  return el.closest(ASIDES) ? 'asides' : null
}

let lastPanel: Panel | null = null
const note = (e: Event): void => void (lastPanel = panelOf(e.target))

export function installPanelMemory(): () => void {
  window.addEventListener('pointerdown', note, true)
  window.addEventListener('focusin', note, true)
  return () => {
    window.removeEventListener('pointerdown', note, true)
    window.removeEventListener('focusin', note, true)
  }
}

const SHOWN: Record<Panel, (s: State) => boolean> = {
  terminal: terminalOnScreen,
  browser: browserOnScreen,
  asides: (s) => asideOpen(s) || (s.panelFacet === 'asides' && panelOpen(s)),
  board: boardOnScreen
}

export function enterByKey(key: string): void {
  const s = useStore.getState()
  lastPanel = key in SHOWN && SHOWN[key as Panel](s) ? (key as Panel) : null
  if (!lastPanel || panelOf(document.activeElement) === lastPanel) return
  ;(document.activeElement as HTMLElement | null)?.blur()
  if (lastPanel === 'terminal') requestAnimationFrame(() => focusShownTerminal(useStore.getState()))
}

export function newInPanel(s: PanelState): void {
  const sessionId = s.activeId
  const panel = panelOf(document.activeElement) ?? lastPanel
  if (!sessionId || !panel) return
  if (panel === 'terminal') {
    const projectId = s.sessions.find((x) => x.id === sessionId)?.projectId
    if (projectId && !terminalsFull(s.terminals[projectId])) void newTerminal(s, sessionId)
  } else if (panel === 'browser') newPageIn(s, sessionId)
  else if (panel === 'asides') s.openNewAside()
}

async function newTerminal(s: PanelState, sessionId: string): Promise<void> {
  const reason = await s.createTerminal(sessionId)
  if (reason) s.flashHint(getT()(OPEN_NOTE[reason]), 4000)
}
