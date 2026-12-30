// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asWorkspaceId, type AgentEngine, type ProjectId, type QuitFacts } from '@shared/protocol'
import { MAGNIFY_SIZES, type PanelFacet, type SettingsTab, type State } from '../types'
import { panelOpen, reviewDockShown } from '../helpers'
import { sessionEngineOf } from '../context-window'
import { filesGiveWay } from './files-place'
import { cmdWBlocked, topCmdWSurface } from '../surface-ladder'
import { trace } from '../../components/lib/trace'
import { chordLabel } from '../../components/lib/chords'
import { runCommand } from '../../shortcuts/router'
import type { EventHandlers, Slice, StoreGet, StoreSet } from './kit'
import { openMcpSettings, type McpInitial } from './mcp-open'
import { getT } from '../../i18n'

const api = window.api
const log = trace('store')

export type PaletteScope = 'all' | 'sessions' | 'actions' | 'files'

export interface Magnified {
  sessionId: string
  who: 'user' | 'assistant' | 'aside'
  text: string
  id?: string | undefined
}

export interface ShellSlice {
  sidebarOpen: boolean
  panelFacet: PanelFacet
  dockCollapsed: boolean
  magnify: Magnified | null
  magnifySizeIdx: number
  settingsOpen: boolean
  settingsTab: SettingsTab | null
  settingsRequest: number
  settingsEngine: AgentEngine | null
  commandPalette: boolean
  paletteScope: PaletteScope
  hint: string | null
  escStopFor: string | null
  mcpInitial: McpInitial | null
  quitSheet: QuitFacts | null

  toggleSidebar(): void
  setPanelFacet(f: PanelFacet): void
  showFacet(f: PanelFacet): void
  revealFacet(f: PanelFacet): void
  toggleDockCollapsed(): void
  openMagnify(m: Magnified): void
  closeMagnify(): void
  stepMagnify(delta: number): void
  openSettings(tab?: SettingsTab, engine?: AgentEngine, projectId?: ProjectId): void
  closeSettings(): void
  setSettingsEngine(engine: AgentEngine): void
  openCommandPalette(scope?: PaletteScope): void
  closeCommandPalette(): void
  setPaletteScope(scope: PaletteScope): void
  openMcp(initial?: McpInitial): void
  closeTopSurface(): void
  flashHint(hint: string, ms: number): void
  armEscStop(sessionId: string): void
  disarmEscStop(): void
  confirmQuit(action: 'quit' | 'compact-then-quit'): void
  dismissQuitSheet(): void
}

const ESC_STOP_MS = 2000
let escStopTimer: ReturnType<typeof setTimeout> | undefined

function hintAndEscStop(set: StoreSet, get: StoreGet): Pick<ShellSlice, 'flashHint' | 'armEscStop' | 'disarmEscStop'> {
  return {
    flashHint: (hint, ms) => {
      set({ hint })
      setTimeout(() => {
        if (get().hint === hint) set({ hint: null })
      }, ms)
    },
    armEscStop: (sessionId) => {
      clearTimeout(escStopTimer)
      set({ escStopFor: sessionId })
      escStopTimer = setTimeout(() => get().disarmEscStop(), ESC_STOP_MS)
    },
    disarmEscStop: () => {
      clearTimeout(escStopTimer)
      if (get().escStopFor !== null) set({ escStopFor: null })
    }
  }
}

const FULL_AT = { terminal: 'termAt', details: 'detailsAt', tasks: 'tasksAt', board: 'boardAt', sessionMap: 'sessionMapAt' } as const

function fullGivesWay(s: State, facet: PanelFacet): Partial<State> {
  const others = Object.entries(FULL_AT).filter(([tool, at]) => tool !== facet && s[at] === 'full')
  return Object.fromEntries(others.map(([, at]) => [at, null]))
}

export const createShellSlice: Slice<ShellSlice> = (set, get) => ({
  sidebarOpen: localStorage.getItem('sidebarOpen') !== 'false',
  panelFacet: 'changes',
  dockCollapsed: true,
  magnify: null,
  magnifySizeIdx: 1,
  settingsOpen: false,
  settingsTab: null,
  settingsRequest: 0,
  settingsEngine: null,
  commandPalette: false,
  paletteScope: 'all',
  hint: null,
  escStopFor: null,
  mcpInitial: null,
  quitSheet: null,

  toggleSidebar: () =>
    set((s) => {
      const sidebarOpen = !s.sidebarOpen
      localStorage.setItem('sidebarOpen', String(sidebarOpen))
      return { sidebarOpen }
    }),
  setPanelFacet: (panelFacet) => {
    const s = get()
    s.showSide()
    set({
      panelFacet,
      ...(panelFacet !== 'files' ? filesGiveWay(s) : {}),
      ...(reviewDockShown(s) ? { reviewDocked: false } : {}),
      ...(panelFacet !== 'changes' ? { reviewFull: false, reviewFloat: false, reviewDocked: false } : {}),
      ...(s.browserFull && panelFacet !== 'browser' ? { browserFull: false } : {}),
      ...fullGivesWay(s, panelFacet)
    })
  },
  showFacet: (id) => {
    const s = get()
    if (id === 'changes') return s.toggleChanges()
    if (id === 'files') return s.toggleFiles()
    s.showSide()
    const wasOpen = s.panelFacet === id && panelOpen(s) && !reviewDockShown(s)
    log('showFacet', { facet: id, wasOpen })
    if (wasOpen) s.toggleDockCollapsed()
    else s.revealFacet(id)
  },
  revealFacet: (id) => {
    const s = get()
    s.setPanelFacet(id)
    if (s.dockCollapsed) s.toggleDockCollapsed()
  },
  toggleDockCollapsed: () => set((s) => ({ dockCollapsed: !s.dockCollapsed })),

  openMagnify: (m) => set({ magnify: m }),
  closeMagnify: () => set({ magnify: null }),
  stepMagnify: (delta) =>
    set((s) => ({
      magnifySizeIdx: Math.max(0, Math.min(MAGNIFY_SIZES.length - 1, s.magnifySizeIdx + delta))
    })),

  openSettings: (tab, engine, projectId) =>
    set((s) => ({
      settingsOpen: true, ...(projectId ? { selectedProjectId: projectId } : {}),
      settingsTab: tab ?? null,
      settingsRequest: s.settingsRequest + 1,
      settingsEngine: engine ?? sessionEngineOf(s, s.activeId)
    })),
  closeSettings: () => set({ settingsOpen: false }),
  setSettingsEngine: (settingsEngine) => set({ settingsEngine }),

  openCommandPalette: (scope = 'all') => {
    const pid = get().sessions.find((x) => x.id === get().activeId)?.projectId ?? get().selectedProjectId
    if (pid) get().hydrateRecentFiles(pid)
    set({ commandPalette: true, paletteScope: scope })
  },
  closeCommandPalette: () => set({ commandPalette: false }),
  setPaletteScope: (paletteScope) => set({ paletteScope }),

  openMcp: (initial) => openMcpSettings(set, get, initial),

  closeTopSurface() {
    const s = get()
    if (cmdWBlocked(s)) return log('chord', { chord: '⌘W', action: 'blocked' })
    const top = topCmdWSurface(s)
    if (top) {
      log('chord', { chord: '⌘W', action: 'closeSurface', surface: top.id })
      return top.close()
    }
    if (panelOpen(s) && s.view === 'session') {
      log('chord', { chord: '⌘W', action: 'closeSurface', surface: 'panel' })
      return s.toggleDockCollapsed()
    }
    if (s.termBottom && s.view === 'session') {
      log('chord', { chord: '⌘W', action: 'closeSurface', surface: 'terminalBottom' })
      return s.closeTerminalTool()
    }
    log('chord', { chord: '⌘W', action: 'noSurface' })
    if (!localStorage.getItem('cmdWHintShown')) {
      localStorage.setItem('cmdWHintShown', '1')
      s.flashHint(getT()('chrome.hint.cmdW', { close: chordLabel('close'), quit: chordLabel('quit') }), 4000)
    }
  },

  ...hintAndEscStop(set, get),

  confirmQuit: (action) => {
    log('confirmQuit', { action })
    set({ quitSheet: null })
    api.confirmQuit(action).catch(() => {})
  },
  dismissQuitSheet: () => {
    set({ quitSheet: null, updateRestarting: false })
    api.dismissQuit().catch(() => {})
  }
})

export const shellEvents: EventHandlers<'quit.sheet' | 'settings.open' | 'menu.command'> = {
  'quit.sheet': (set, _get, e) => {
    set({ quitSheet: e.facts })
  },
  'settings.open': (_set, get, e) => {
    get().openSettings(e.tab)
  },
  'menu.command': (_set, get, e) => {
    if (e.workspaceId) get().switchWorkspace(asWorkspaceId(e.workspaceId))
    else runCommand(e.id)
  }
}
