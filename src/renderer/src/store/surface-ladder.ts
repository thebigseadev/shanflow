// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlacementMode } from '../components/lib/placement/mode'
import type { State } from './types'
import { asideAt } from './aside-selectors'
import { filesFileDocked, messagesShown, tasksOnScreen } from './dock-visibility'
import { lastTouched } from './last-touched'
import { closePopover, openPopover } from './popover'

export type SurfaceId =
  | 'quitSheet'
  | 'scheduleForm'
  | 'worktreeForm'
  | 'smartRunPopup'
  | 'commandPalette'
  | 'glance'
  | 'popoverItem'
  | 'popover'
  | 'item'
  | 'review'
  | 'filesFile'
  | 'changesOut'
  | 'filesOut'
  | 'terminalOut'
  | 'terminalBottom'
  | 'detailsOut'
  | 'tasksOut'
  | 'boardOut'
  | 'sessionMapOut'
  | 'browser'
  | 'magnify'
  | 'settings'
  | 'messagesOut'
  | 'asides'
  | 'agent'

interface SurfaceRung {
  id: SurfaceId
  isOpen(s: State): boolean
  overlay: boolean
  close?(s: State): void
}

const onSide =
  (open: (s: State) => boolean) =>
  (s: State): boolean =>
    !s.sideHidden && open(s)

export const SURFACE_LADDER: readonly SurfaceRung[] = [
  { id: 'quitSheet', isOpen: (s) => s.quitSheet != null, overlay: true },
  { id: 'scheduleForm', isOpen: (s) => s.scheduleForm != null, overlay: true, close: (s) => s.closeScheduleForm() },
  { id: 'worktreeForm', isOpen: (s) => s.wtNaming != null, overlay: true, close: (s) => s.endWorktreeName() },
  { id: 'commandPalette', isOpen: (s) => s.commandPalette, overlay: true, close: (s) => s.closeCommandPalette() },
  { id: 'glance', isOpen: (s) => s.glance != null, overlay: true, close: (s) => s.closeGlance() },
  { id: 'magnify', isOpen: (s) => s.magnify != null, overlay: true, close: (s) => s.closeMagnify() },
  { id: 'settings', isOpen: (s) => s.settingsOpen, overlay: true, close: (s) => s.closeSettings() },
  { id: 'popoverItem', isOpen: (s) => itemInPopover(s) != null, overlay: false, close: (s) => itemInPopover(s)!() },
  { id: 'popover', isOpen: (s) => openPopover(s) != null, overlay: false, close: (s) => closePopover(s, openPopover(s)!) },
  { id: 'item', isOpen: (s) => itemCloser(s) != null, overlay: false, close: (s) => itemCloser(s)!() },
  { id: 'review', isOpen: onSide((s) => s.reviewDocked), overlay: false, close: (s) => s.hideChanges() },
  { id: 'filesFile', isOpen: filesFileDocked, overlay: false, close: (s) => s.hideFiles() },
  { id: 'browser', isOpen: (s) => s.browserFull || s.browserFloat, overlay: false, close: (s) => s.closeBrowser() },
  { id: 'asides', isOpen: (s) => asideAt(s) === 'float', overlay: true, close: (s) => s.toggleAsides() },
  { id: 'agent', isOpen: (s) => s.agentStack.length > 0 && tasksOnScreen(s) && s.tasksAt !== 'popover', overlay: true, close: (s) => s.closeTasks() },
  { id: 'changesOut', isOpen: (s) => s.reviewFull || s.reviewFloat, overlay: false, close: (s) => s.hideChanges() },
  { id: 'filesOut', isOpen: (s) => s.filesAt != null, overlay: false, close: (s) => s.hideFiles() },
  { id: 'terminalOut', isOpen: (s) => s.termAt === 'float' || s.termAt === 'full', overlay: false, close: (s) => s.closeTerminalTool() },
  { id: 'terminalBottom', isOpen: (s) => s.termBottom && focusIn('.term-bottom'), overlay: false, close: (s) => s.closeTerminalTool() },
  { id: 'detailsOut', isOpen: (s) => s.detailsAt === 'float' || s.detailsAt === 'full', overlay: false, close: (s) => s.dismissTool('details') },
  { id: 'tasksOut', isOpen: (s) => s.tasksAt === 'float' || s.tasksAt === 'full', overlay: false, close: (s) => s.closeTasks() },
  { id: 'boardOut', isOpen: (s) => s.boardAt === 'float' || s.boardAt === 'full', overlay: false, close: (s) => s.closeBoard() },
  { id: 'sessionMapOut', isOpen: (s) => s.sessionMapAt === 'float' || s.sessionMapAt === 'full', overlay: false, close: (s) => s.closeSessionMap() },
  { id: 'messagesOut', isOpen: messagesShown, overlay: false, close: (s) => s.closeMessages() },
  { id: 'smartRunPopup', isOpen: onSide((s) => s.smartRunPopup != null), overlay: true }
]

const focusIn = (sel: string): boolean => document.activeElement?.closest(sel) != null

const ITEM_CLOSERS: Record<string, (s: State) => (() => void) | null> = {
  changes: (s) => (s.reviewDocked ? s.closeReview : null),
  files: (s) => (s.filesFile ? s.closeFilesFile : null),
  tasks: (s) => (s.agentStack.length ? () => s.popAgentTo(s.agentStack.length - 2) : null),
  asides: (s) => s.closeAsideItem,
  board: (s) => (s.boardItemOpen !== null ? () => s.openBoardItem(null) : null),
  messages: (s) => (s.activeId && s.messagesPeer[s.activeId] ? () => s.showConversation(null) : null)
}

function itemCloser(s: State): (() => void) | null {
  const at = lastTouched()
  const tool = at && !at.closest('.lt-slide') ? at.closest<HTMLElement>('.lt-main[data-tool]')?.dataset.tool : undefined
  return (tool && ITEM_CLOSERS[tool]?.(s)) || null
}

const itemInPopover = (s: State): (() => void) | null => (lastTouched()?.closest('.ladder-popover') ? itemCloser(s) : null)

export function topCmdWSurface(s: State): { id: SurfaceId; close(): void } | null {
  const rung = SURFACE_LADDER.find((r) => r.close && r.isOpen(s))
  return rung ? { id: rung.id, close: () => rung.close!(s) } : null
}

export function cmdWBlocked(s: State): boolean {
  return SURFACE_LADDER.some((r) => !r.close && r.isOpen(s))
}

export function overlayAbove(s: State, below?: SurfaceId): boolean {
  const end = below ? SURFACE_LADDER.findIndex((r) => r.id === below) : SURFACE_LADDER.length
  return SURFACE_LADDER.slice(0, end).some((r) => r.overlay && r.isOpen(s))
}

export const sheetOverPopover = (s: State): boolean => overlayAbove(s, 'popover') || s.smartRunPopup != null

export const escYields = (s: State, at: PlacementMode): boolean => (at === 'popover' ? s.sideHidden || sheetOverPopover(s) : overlayAbove(s))
