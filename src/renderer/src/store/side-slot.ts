// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StoreApi } from 'zustand'
import type { PanelFacet, State } from './types'
import { dockedFacet, floatedFacet, fullFacets, reviewDockShown } from './dock-visibility'
import { TOOL_IDS, type ToolId } from './tool-slot'

const isTool = (f: string): f is ToolId => (TOOL_IDS as readonly string[]).includes(f)

function undock(s: State, dock: PanelFacet): void {
  if (dock === 'changes') s.hideChanges()
  else s.toggleDockCollapsed()
}

export function putFloatAway(s: State, float: PanelFacet): void {
  if (float === 'asides') s.toggleAsides()
  else if (float === 'messages') s.closeMessages()
  else if (isTool(float)) s.dismissTool(float)
}

function dockGivesWay(s: State, full: PanelFacet): void {
  const docked = s.dockCollapsed ? null : s.panelFacet
  const dock = reviewDockShown(s) ? 'changes' : docked
  if (dock && dock !== full) undock(s, dock)
}

function fullGivesWay(s: State, prev: State): void {
  const was = fullFacets(prev)
  const fulls = fullFacets(s)
  const float = floatedFacet(s)
  const newFloat = float !== floatedFacet(prev) ? float : null
  const came = fulls.find((f) => !was.includes(f)) ?? newFloat
  if (!came) return
  if (fulls.includes(came)) dockGivesWay(s, came)
  for (const f of was) if (f !== came && fulls.includes(f) && isTool(f)) s.dismissTool(f)
  if (float && !newFloat && float !== came) putFloatAway(s, float)
}

export function bindSideSlot(store: Pick<StoreApi<State>, 'subscribe'>): void {
  store.subscribe((s, prev) => {
    if (s.activeId !== prev.activeId) return
    fullGivesWay(s, prev)
    const float = floatedFacet(s)
    const dock = dockedFacet(s)
    if (!float || !dock) return
    if (float !== floatedFacet(prev)) undock(s, dock)
    else if (dock !== dockedFacet(prev)) putFloatAway(s, float)
  })
}
