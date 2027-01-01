// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isDockShownView, useStore } from '../../store'
import { openPanel } from '../../store/panel-places'
import { openPopover } from '../../store/popover'
import type { State } from '../../store/types'
import { AsidesView } from '../AsidesView'
import { LeavingGuard } from '../LeavingGuard'
import { RightDock } from '../RightDock'
import { CloseReach } from './CloseReach'

function whatShows(s: State): string {
  const panel = openPanel(s)
  return [s.view, s.activeId, panel?.tool, panel?.at, openPopover(s), s.termBottom].join('|')
}

export function SidePanels(): React.JSX.Element {
  const view = useStore((s) => s.view)
  const shows = useStore(whatShows)
  return (
    <LeavingGuard of={shows}>
      <CloseReach>
        {isDockShownView(view) && <RightDock />}
        {}
        {view === 'session' && <AsidesView />}
      </CloseReach>
    </LeavingGuard>
  )
}
