// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import type { ToolScope, ToolWindowTool } from '@shared/protocol'
import { WindowOfContext } from '../components/lib/placement/WindowOf'
import { HouseTooltip } from '../components/lib/overlay/HouseTooltip'
import { startToolPush } from './toolPush'
import { TerminalWindowApp } from './terminal/TerminalWindowApp'
import { BrowserWindowApp } from './browser/BrowserWindowApp'
import { TasksWindowApp } from './tasks/TasksWindowApp'
import { BoardWindowApp } from './board/BoardWindowApp'
import { SessionMapWindowApp } from './session-map/SessionMapWindowApp'

export type HostedTool = Extract<ToolWindowTool, 'terminal' | 'browser' | 'tasks' | 'board' | 'sessionMap'>

export const HOSTED_TOOLS: readonly HostedTool[] = ['terminal', 'browser', 'tasks', 'board', 'sessionMap']

function ToolApp({ tool, scope }: { tool: HostedTool; scope: ToolScope | null }): React.JSX.Element {
  if (tool === 'terminal') return <TerminalWindowApp scope={scope} />
  if (tool === 'browser') return <BrowserWindowApp scope={scope} />
  if (tool === 'board') return <BoardWindowApp scope={scope} />
  if (tool === 'sessionMap') return <SessionMapWindowApp scope={scope} />
  return <TasksWindowApp scope={scope} />
}

export function ToolWindowRoot({ tool }: { tool: HostedTool }): React.JSX.Element {
  const [scope, setScope] = useState<ToolScope | null>(null)
  const [name, setName] = useState('')
  useEffect(() => startToolPush(setScope, setName), [])
  return (
    <WindowOfContext.Provider value={name}>
      <ToolApp tool={tool} scope={scope} />
      <HouseTooltip />
    </WindowOfContext.Provider>
  )
}
