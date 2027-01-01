// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import type { PanelFacet } from '../../store/surface-types'
import { BgTasksSurface } from '../agents/BgTasksSurface'
import { TerminalSurface } from './terminal/TerminalSurface'
import { FacetPanel } from './FacetPanel'
import { FilesPane } from '../../fileviewer/FilesPane'
import { BrowserSurface } from '../browser/BrowserSurface'
import { DetailsSurface } from '../details/DetailsSurface'
import { AsidesDock } from '../AsidesView'
import { BoardPanel } from '../board/BoardPanel'
import { SessionMapPanel } from '../session-map/SessionMapPanel'
import { MessagesPanel } from '../messages/MessagesPanel'
import { PanelGuard } from './PanelGuard'
import { ToolEdge } from '../lib/placement/ToolEdge'
import { dockTool } from '../../dockTool'
import { dockLiveTargets } from '../../dockGeometry'

const dockPane = (): HTMLElement | null => document.querySelector('.dock-right > .panel')

function DockEdge(): React.JSX.Element {
  const tool = useStore(dockTool)
  return <ToolEdge className="panel-resizer" tool={tool} slot="dock" pane={dockPane} targets={dockLiveTargets} />
}

const DOCKED: Record<PanelFacet, () => React.JSX.Element> = {
  changes: () => <FacetPanel />,
  tasks: () => <BgTasksSurface />,
  files: () => <FilesPane placement="dock" />,
  browser: () => <BrowserSurface placement="dock" />,
  details: () => <DetailsSurface placement="dock" />,
  asides: () => <AsidesDock />,
  board: () => <BoardPanel placement="dock" />,
  sessionMap: () => <SessionMapPanel placement="dock" />,
  messages: () => <MessagesPanel placement="dock" />,
  terminal: () => <TerminalSurface placement="dock" />
}

export function PanelBody({ reviewDocked, tasksFacet }: { reviewDocked: boolean; tasksFacet: boolean }): React.JSX.Element {
  const panelFacet = useStore((s) => s.panelFacet)
  const tool = reviewDocked ? 'changes' : tasksFacet ? 'tasks' : panelFacet
  return (
    <>
      <DockEdge />
      <PanelGuard tool={tool} at="dock">
        {DOCKED[tool]()}
      </PanelGuard>
    </>
  )
}
