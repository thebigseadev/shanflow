// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SendCommand } from '@shared/protocol'
import { fillPercent } from '@shared/context-fill'
import type { State } from '../types'
import type { StoreGet, StoreSet } from './kit'
import { advertisedWindow } from '../context-window'
import { trace } from '../../components/lib/trace'
import { endRunPatch } from '../run-end'
import { patchPhase } from '../run-phase'
import { turnRunning } from '../session-status'

const api = window.api
const log = trace('store')

export function commandRun(s: State, sid: string, command: SendCommand): Partial<State> {
  return patchPhase(s, sid, command === 'clear' ? { clearingContext: true } : { awaitingCompact: true })
}

export async function compactImpl(set: StoreSet, get: StoreGet, id: string): Promise<void> {
  const trusted = get().sessionTrusted(id)
  if (trusted !== true && !(await trusted)) return
  const shown = !turnRunning(get(), id)
  log('compact', { sid: id, shown })
  if (shown) set((s) => commandRun(s, id, 'compact'))
  try {
    const receipt = await api.runCommand(id, 'compact')
    if (shown && receipt.kind === 'queued') set((s) => patchPhase(s, id, { awaitingCompact: undefined }))
    if (!shown && receipt.kind === 'command' && turnRunning(get(), id)) set((s) => commandRun(s, id, 'compact'))
  } catch (err) {
    log.error('compact.err', { sid: id, err: String(err) })
    if (shown) set((s) => endRunPatch(s, id, 'rejected'))
  }
}

export async function refreshUsageImpl(set: StoreSet, sessionId: string): Promise<boolean> {
  const u = await api.getUsage(sessionId).catch(() => null)
  if (!u) return false
  log('refreshUsage', { sid: sessionId, contextTokens: u.contextTokens })
  set((s) => {
    const prev = s.usage[sessionId] ?? { contextTokens: 0, contextWindow: 0, costUsd: 0, tokens: 0 }
    const contextWindow =
      prev.contextWindow > 0 ? prev.contextWindow : (u.contextWindow ?? advertisedWindow(s, sessionId))
    const percentage = fillPercent(u.contextTokens, contextWindow) ?? prev.percentage
    return {
      usage: {
        ...s.usage,
        [sessionId]: { ...prev, contextTokens: u.contextTokens, contextWindow, percentage }
      }
    }
  })
  return true
}
