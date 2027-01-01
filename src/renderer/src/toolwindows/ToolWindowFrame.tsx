// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import type { InAppPlacement, ToolScope, ToolWindowTool } from '@shared/protocol'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { SurfaceHead, type SurfaceHeadBack } from '../components/lib/placement/SurfaceHead'
import type { PlacementWaiting } from '../components/lib/placement/PlacementSwitcher'
import type { PlacementMode } from '../components/lib/placement/mode'
import type { MessageKey } from '@shared/i18n'
import { useT } from '../i18n'

const TOOL_NAME: Record<ToolWindowTool, MessageKey> = {
  files: 'files.title',
  changes: 'files.tool.changes',
  terminal: 'files.terminal.title',
  browser: 'files.browser.title',
  tasks: 'files.tasks.title',
  board: 'board.title',
  sessionMap: 'session-map.title'
}

export function ToolWindowFrame({
  tool,
  scope,
  title,
  lead,
  aside,
  offered,
  waiting,
  actions,
  back,
  beforeBack,
  children
}: {
  tool: ToolWindowTool
  scope: ToolScope | null
  title?: ReactNode
  lead?: ReactNode
  aside?: ReactNode
  offered: InAppPlacement[]
  waiting?: PlacementWaiting | undefined
  actions?: ReactNode
  back?: SurfaceHeadBack | undefined
  beforeBack?: () => Promise<void>
  children: ReactNode
}): React.JSX.Element {
  const t = useT()
  const name = t(TOOL_NAME[tool])
  const toMain = (m: PlacementMode): void => {
    if (m === 'window' || m === 'popover' || m === 'bottom' || !scope) return
    const place = (): void => void window.api.placeTool(tool, scope, m)
    if (beforeBack) void beforeBack().then(place)
    else place()
  }
  const control = {
    dock: true,
    placement: 'window' as const,
    allowedModes: [...offered, 'window' as const],
    onPlacement: toMain,
    switcherLabel: t('files.toolPlacement', { tool: name })
  }
  const failed = (message: ReactNode): React.JSX.Element => (
    <div className="tw-frame" data-tool={tool}>
      <SurfaceHead {...control} title={<span className="tw-title">{name}</span>} />
      <div className="tw-body">{message}</div>
    </div>
  )
  const main = (
    <>
      <SurfaceHead
        {...control}
        title={
          <>
            {lead}
            <span className="tw-title">{title ?? name}</span>
          </>
        }
        actions={actions}
        back={back}
        waiting={waiting}
      />
      <div className="tw-body">{children}</div>
    </>
  )
  return (
    <ErrorBoundary frame={failed}>
      <div className={aside ? 'tw-frame has-aside' : 'tw-frame'} data-tool={tool}>
        {aside === undefined ? (
          main
        ) : (
          <>
            {aside && <div className="tw-aside">{aside}</div>}
            <div className="tw-main">{main}</div>
          </>
        )}
      </div>
    </ErrorBoundary>
  )
}
