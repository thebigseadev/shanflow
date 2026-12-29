// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineScope } from '@shared/protocol'
import { useStore } from '../../store'
import type { OpenTerminalFailure } from '../../store/slices/terminal'
import { showTerminal } from './show-terminal'

export async function signInInAgy(scope: EngineScope): Promise<OpenTerminalFailure | null> {
  const projectId = typeof scope === 'string' ? useStore.getState().sessions.find((x) => x.id === scope)?.projectId : scope.projectId
  const shown = await showTerminal(projectId, () => window.api.openAgyMcpTerminal(scope))
  return typeof shown === 'string' ? shown : null
}
