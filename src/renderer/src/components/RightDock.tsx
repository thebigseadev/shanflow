// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore, termDockShown, filesFullShown, panelOpen, browserOnScreen, reviewDockShown } from '../store'
import type { ReactNode } from 'react'
import type { State } from '../store/types'
import type { PanelFacet } from '../store/surface-types'
import type { InWindowPlacement } from './lib/placement/mode'
import { termShown } from '../store/term-items'
import { PanelBody } from './dock/PanelBody'
import { PanelGuard } from './dock/PanelGuard'
import { SmartRunPopup } from './smartrun/SmartRunPopup'
import { TerminalSurface } from './dock/terminal/TerminalSurface'
import { FilesOver } from '../fileviewer/FilesOver'
import { ChangesOver } from './review/ChangesOver'
import { useExpandStage, type ExpandStage } from './lib/placement/useExpandStage'
import { ToolRail } from './dock/ToolRail'
import { BrowserSurface } from './browser/BrowserSurface'
import { DetailsSurface } from './details/DetailsSurface'
import { TasksOverlay } from './agents/TasksOverlay'
import { BoardPanel } from './board/BoardPanel'
import { SessionMapPanel } from './session-map/SessionMapPanel'
import { MessagesPanel } from './messages/MessagesPanel'

function panelClass(termDocked: boolean): string {
  return `panel${termDocked ? ' term-docked' : ''}`
}

const live = (stage: ExpandStage | null): boolean => stage != null && stage !== 'out'

function browserOverAt(s: State): 'popover' | 'float' | 'full' | null {
  if (s.browserFull) return 'full'
  if (s.browserFloat) return 'float'
  const id = s.activeId
  return s.browserPop && id && s.browserOn[id] && s.panelFacet === 'browser' && browserOnScreen(s) ? 'popover' : null
}

function termOverAt(s: State): 'popover' | 'float' | 'full' | null {
  return s.termAt ?? (s.termPop && termDockShown(s) && termShown(s) ? 'popover' : null)
}

const guarded = (tool: PanelFacet, at: InWindowPlacement, panel: ReactNode): React.JSX.Element => (
  <PanelGuard tool={tool} at={at}>
    {panel}
  </PanelGuard>
)

function TermAtBottom() {
  const bottom = useStore((s) => s.termBottom && s.view === 'session')
  return bottom ? guarded('terminal', 'bottom', <TerminalSurface placement="bottom" />) : null
}

function OverThread() {
  const activeId = useStore((s) => s.activeId)
  const reviewFloat = useStore((s) => s.reviewFloat)
  const termAt = useStore(termOverAt)
  const browserAt = useStore(browserOverAt)
  const detailsAt = useStore((s) => s.detailsAt)
  const tasksAt = useStore((s) => s.tasksAt)
  const boardAt = useStore((s) => s.boardAt)
  const sessionMapAt = useStore((s) => s.sessionMapAt)
  const messagesAt = useStore((s) => s.messagesAt)
  const filesFloat = useStore((s) => s.filesAt === 'float')
  return (
    <>
      {reviewFloat && guarded('changes', 'float', <ChangesOver key={activeId} placement="float" />)}
      {filesFloat && guarded('files', 'float', <FilesOver key={activeId} placement="float" />)}
      {termAt && guarded('terminal', termAt, <TerminalSurface placement={termAt} />)}
      {browserAt && guarded('browser', browserAt, <BrowserSurface placement={browserAt} />)}
      {detailsAt && guarded('details', detailsAt, <DetailsSurface placement={detailsAt} />)}
      {tasksAt && guarded('tasks', tasksAt, <TasksOverlay />)}
      {boardAt && guarded('board', boardAt, <BoardPanel placement={boardAt} />)}
      {sessionMapAt && guarded('sessionMap', sessionMapAt, <SessionMapPanel placement={sessionMapAt} />)}
      {messagesAt && activeId && guarded('messages', messagesAt, <MessagesPanel placement={messagesAt} />)}
    </>
  )
}

export function RightDock() {
  const dockCollapsed = useStore((s) => s.dockCollapsed)
  const termDocked = useStore(termDockShown)
  const tasksFacet = useStore((s) => s.panelFacet === 'tasks')
  const reviewDocked = useStore(reviewDockShown)
  const reviewFloat = useStore((s) => s.reviewFloat)
  const filesFloat = useStore((s) => s.filesAt === 'float')
  const dockOpen = useStore(panelOpen)
  const changesStage = useExpandStage(useStore((s) => s.reviewFull), dockOpen)
  const filesStage = useExpandStage(useStore(filesFullShown), dockOpen)
  const fullUp = live(changesStage) || live(filesStage)
  const changesSheet = live(changesStage) || !live(filesStage) ? changesStage : null
  const filesSheet = changesSheet ? null : filesStage

  return (
    <div className="dock-right">
      {(!dockCollapsed || reviewDocked) && !fullUp && (
        <aside className={panelClass(termDocked)}>
          <PanelBody reviewDocked={reviewDocked} tasksFacet={tasksFacet} />
        </aside>
      )}

      {changesSheet && guarded('changes', 'full', <ChangesOver placement="full" stage={changesSheet} />)}
      {filesSheet && guarded('files', 'full', <FilesOver placement="full" stage={filesSheet} />)}

      <SmartRunPopup />

      <OverThread />
      <TermAtBottom />

      <ToolRail
        reviewDocked={reviewDocked}
        changesOut={changesSheet != null || reviewFloat || reviewDocked}
        filesOut={filesSheet != null || filesFloat}
      />
    </div>
  )
}
