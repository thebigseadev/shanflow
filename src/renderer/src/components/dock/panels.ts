// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InAppPlacement } from '@shared/protocol'
import type { MessageKey } from '@shared/i18n'
import type { useStore } from '../../store'
import type { BrowserPlacement } from '../../store/slices/browser'
import type { PanelFacet } from '../../store/surface-types'
import { ASIDE_MODES, type AsidePlacement } from '../../store/slices/aside-placement'
import { MESSAGES_MODES, type MessagesPlacement } from '../../store/slices/messages-panel'
import type { PlacementMode } from '../lib/placement/mode'
import { FILES_RUNGS } from '../../fileviewer/filesRungs'
import { REVIEW_RUNGS } from '../review/placement'
import { TERMINAL_MODES } from './terminal/terminalTool'
import { TASKS_MODES } from '../agents/tasks-modes'
import { BOARD_MODES } from '../board/board-modes'
import { SESSION_MAP_MODES } from '../session-map/session-map-modes'

export type AppState = ReturnType<typeof useStore.getState>

export interface PanelControl {
  name: MessageKey
  modes: PlacementMode[]
  place(s: AppState, m: PlacementMode): void
  close(s: AppState): void
}

const inApp = (m: PlacementMode): InAppPlacement => m as InAppPlacement

export const PANELS: Record<PanelFacet, PanelControl> = {
  details: {
    name: 'chrome.palette.details',
    modes: ['popover', 'float', 'dock', 'full'],
    place: (s, m) => s.setDetailsPlacement(m),
    close: (s) => s.dismissTool('details')
  },
  browser: {
    name: 'chrome.palette.browser',
    modes: ['popover', 'float', 'dock', 'full', 'window'],
    place: (s, m) => (m === 'window' ? void s.placeToolWindow('browser') : s.placeBrowser(m as BrowserPlacement)),
    close: (s) => s.dismissTool('browser')
  },
  files: {
    name: 'chrome.palette.scope.files',
    modes: FILES_RUNGS,
    place: (s, m) => (m === 'window' ? s.openFilesWindow() : s.placeFiles(inApp(m))),
    close: (s) => s.dismissTool('files')
  },
  changes: {
    name: 'chrome.details.changes',
    modes: REVIEW_RUNGS,
    place: (s, m) => (m === 'window' ? void s.openReviewWindow() : s.placeChanges(inApp(m), null)),
    close: (s) => s.dismissTool('changes')
  },
  terminal: { name: 'chrome.palette.terminal', modes: TERMINAL_MODES, place: (s, m) => s.placeTerminal(m), close: (s) => s.dismissTool('terminal') },
  tasks: { name: 'chrome.palette.backgroundTasks', modes: TASKS_MODES, place: (s, m) => s.placeTasks(m), close: (s) => s.dismissTool('tasks') },
  board: { name: 'board.title', modes: BOARD_MODES, place: (s, m) => s.placeBoard(m), close: (s) => s.dismissTool('board') },
  sessionMap: { name: 'session-map.title', modes: SESSION_MAP_MODES, place: (s, m) => s.placeSessionMap(m), close: (s) => s.dismissTool('sessionMap') },
  messages: { name: 'chrome.palette.messages', modes: MESSAGES_MODES, place: (s, m) => s.placeMessages(m as MessagesPlacement), close: (s) => s.closeMessages() },
  asides: { name: 'chrome.palette.sideChats', modes: ASIDE_MODES, place: (s, m) => s.setAsidePlacement(m as AsidePlacement), close: (s) => s.toggleAsides() }
}
