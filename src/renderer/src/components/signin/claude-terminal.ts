// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpServerStatus } from '@shared/protocol'
import { useStore } from '../../store'
import type { OpenTerminalFailure } from '../../store/slices/terminal'
import { showTerminal } from './show-terminal'

const projectOf = (sessionId: string): string | undefined => useStore.getState().sessions.find((s) => s.id === sessionId)?.projectId

export const openClaudeCode = (sessionId: string): Promise<unknown> =>
  showTerminal(projectOf(sessionId), () => window.api.openClaudeTerminal(sessionId))

const runs = (terminalId: string): boolean =>
  Object.values(useStore.getState().terminals).some((list) => list.some((t) => t.terminalId === terminalId && !t.exit))

const ended = (terminalId: string): Promise<void> =>
  new Promise((resolve) => {
    const stop = useStore.subscribe(() => check())
    const check = (): void => {
      if (runs(terminalId)) return
      stop()
      resolve()
    }
    check()
  })

export type McpTerminalEnd = { status: McpServerStatus['status'] | undefined } | { unopened: OpenTerminalFailure }

export async function mcpInTerminal(projectId: string, name: string, verb: 'login' | 'logout', opened: () => void = () => {}): Promise<McpTerminalEnd> {
  const shown = await showTerminal(projectId, () => window.api.openClaudeMcpTerminal(projectId, name, verb))
  if (typeof shown === 'string') return { unopened: shown }
  opened()
  await ended(shown.terminalId)
  const now = await window.api.reconnectProjectMcpServer(projectId, name).catch(() => null)
  return { status: now?.status }
}
