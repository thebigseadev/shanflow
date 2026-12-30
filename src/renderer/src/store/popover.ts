// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asideAt } from './aside-selectors'
import { browserOnScreen, termDockShown } from './dock-visibility'
import { termShown } from './term-items'
import type { PanelFacet, State } from './types'

export type PopoverTool = Extract<PanelFacet, 'details' | 'tasks' | 'messages' | 'asides' | 'terminal' | 'browser'>

const termCard = (s: State): boolean => s.termPop && termDockShown(s) && termShown(s) !== null

const browserCard = (s: State): boolean => s.browserPop && !!s.activeId && !!s.browserOn[s.activeId] && s.panelFacet === 'browser' && !s.browserFull && !s.browserFloat && browserOnScreen(s)

export function ownPopover(s: State): 'details' | 'tasks' | 'messages' | 'asides' | null {
  if (s.detailsAt === 'popover') return 'details'
  if (s.tasksAt === 'popover') return 'tasks'
  if (s.messagesAt === 'popover') return 'messages'
  return asideAt(s) === 'popover' ? 'asides' : null
}

const SHOWN: Record<PopoverTool, (s: State) => boolean> = {
  details: (s) => s.detailsAt === 'popover' && !s.sideHidden,
  tasks: (s) => s.tasksAt === 'popover' && !s.sideHidden,
  messages: (s) => s.messagesAt === 'popover' && !s.sideHidden,
  asides: (s) => asideAt(s) === 'popover',
  terminal: termCard,
  browser: browserCard
}

const CLOSE: Record<PopoverTool, (s: State) => void> = {
  details: (s) => s.closeDetails(),
  tasks: (s) => s.closeTasks(),
  messages: (s) => s.closeMessages(),
  asides: (s) => s.toggleAsides(),
  terminal: (s) => s.backToTermList(),
  browser: (s) => s.showBrowserPage(s.activeId!, null)
}

const TOOLS = Object.keys(SHOWN) as PopoverTool[]

export const popoversShown = (s: State): PopoverTool[] => TOOLS.filter((t) => SHOWN[t](s))

export const openPopover = (s: State): PopoverTool | null => popoversShown(s)[0] ?? null

export const popoverHeld = (s: State): boolean => ownPopover(s) !== null || openPopover(s) !== null

export const closePopover = (s: State, tool: PopoverTool): void => CLOSE[tool](s)
