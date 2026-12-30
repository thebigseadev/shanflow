// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { State } from './store/types'
import { reviewDockShown } from './store/dock-visibility'

type DockToolState = Pick<State, 'panelFacet' | 'reviewDocked' | 'reviewFloat' | 'activeId' | 'view'>

export function dockTool(s: DockToolState): string {
  if (reviewDockShown(s)) return 'changes'
  return s.panelFacet
}
