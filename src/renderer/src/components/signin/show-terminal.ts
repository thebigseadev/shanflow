// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { OpenTerminalResult } from '@shared/protocol'
import { useStore } from '../../store'
import type { OpenTerminalFailure } from '../../store/slices/terminal'

export async function showTerminal(projectId: string | undefined, open: () => Promise<OpenTerminalResult>): Promise<{ terminalId: string } | OpenTerminalFailure> {
  const res = await open().catch(() => null)
  if (!res) return 'spawn-failed'
  if ('unavailable' in res) return res.reason
  const s = useStore.getState()
  if (projectId) await s.loadTerminals(projectId)
  s.closeSettings()
  useStore.getState().enterTerminal(res.terminalId)
  return { terminalId: res.terminalId }
}
