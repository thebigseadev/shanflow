// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore, termDockShown, reviewDockShown, railAway, railFloatHeld, browserPageDocked } from './store'
import { PANEL_FLOOR_PX, THREAD_DRAGGED_MIN_PX, THREAD_MIN_PX } from './components/lib/placement/mode'
import { toolWidth } from './components/lib/placement/widths'
import { dockTool } from './dockTool'
import type { LiveTarget } from './components/lib/placement/liveWidth'
import { TASKS_OPENING } from './components/agents/tasks-modes'
import { BOARD_OPENING } from './components/board/board-modes'

const WIDE_PANEL = {
  terminal: 'clamp(360px, 100% - 704px, 560px)',
  browser: 'clamp(420px, 100% - 704px, 640px)'
} as const

export interface DockGeometry {
  panelW: string
  dockW: string | null
  dockTrack: string | null
  gridTrack: string | null
  classes: string
}

function dockWidth(collapsed: boolean, away: boolean): string | null {
  if (away) return null
  return collapsed ? 'var(--dock-rail-w)' : 'calc(var(--dock-panel-w) + var(--dock-rail-w))'
}

function openingWidth(o: { forced: boolean; termDocked: boolean; pageDocked: boolean; tool: ReturnType<typeof dockTool> }): string {
  if (o.forced) return 'var(--panel-w)'
  if (o.termDocked) return WIDE_PANEL.terminal
  if (o.pageDocked) return WIDE_PANEL.browser
  if (o.tool === 'board') return BOARD_OPENING
  return o.tool === 'tasks' ? TASKS_OPENING : 'var(--panel-w)'
}

export function useDockGeometry(dockShown: boolean): DockGeometry {
  const dockCollapsed = useStore((s) => s.dockCollapsed)
  const termDocked = useStore(termDockShown)
  const pageDocked = useStore(browserPageDocked)
  const reviewDocked = useStore(reviewDockShown)
  const tool = useStore(dockTool)
  const folded = useStore((s) => s.railFolded)
  const sideHidden = useStore((s) => s.sideHidden)
  const away = useStore(railAway)
  const floatHeld = useStore(railFloatHeld)

  const panelForcedOpen = reviewDocked
  const opening = openingWidth({ forced: panelForcedOpen, termDocked, pageDocked, tool })
  const room = '100% - var(--main-left, 0px) - var(--dock-rail-w)'
  const chosenPanelW = toolWidth(tool, 'dock', `min(${opening}, calc(${room} - ${THREAD_MIN_PX}px))`)
  const panelW = `max(${PANEL_FLOOR_PX}px, min(${chosenPanelW}, calc(${room} - ${THREAD_DRAGGED_MIN_PX}px)))`
  const dockW = dockShown ? dockWidth(dockCollapsed && !panelForcedOpen, away) : null
  const dockTrack = sideHidden ? null : dockW
  const railCol = dockW === 'var(--dock-rail-w)' && !sideHidden && !floatHeld
  const classes = `${folded ? ' rail-folded' : ''}${sideHidden ? ' side-hidden' : ''}${away ? ' rail-auto' : ''}${floatHeld ? ' rail-held' : ''}${railCol ? ' rail-col' : ''}`
  return { panelW, dockW, dockTrack, gridTrack: floatHeld ? null : dockTrack, classes }
}

export function dockLiveTargets(): LiveTarget[] {
  return [
    [document.querySelector<HTMLElement>('.dock-right'), 'width', (px) => `calc(${px}px + var(--dock-rail-w))`],
    [document.querySelector<HTMLElement>('.window > .body'), 'grid-template-columns', (px, was) => was.replace('var(--dock-panel-w)', `${px}px`)]
  ]
}
