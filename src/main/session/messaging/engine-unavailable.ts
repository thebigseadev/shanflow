// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { sessionEngine } from '@shared/engines'
import { unavailableNote } from '@shared/nesting'
import type { Ports } from '../../ports'
import { EngineGate } from '../lineage/engine-gate'

export type EngineUnavailablePorts = Pick<
  Ports,
  'sessionStore' | 'codexEngine' | 'antigravityEngine' | 'planUsageCache' | 'providers' | 'nearLimitLedger'
>

interface RunFacts {
  isMidTurn(sessionId: string): boolean
  isStopped(sessionId: string): boolean
}

export type UnavailableCheck = (sessionId: string) => Promise<string | undefined>

export function unavailableCheck(ports: EngineUnavailablePorts, host: RunFacts): UnavailableCheck {
  const engines = new EngineGate(ports)
  const extraUsagePays = (): boolean =>
    !!ports.nearLimitLedger
      ?.list()
      .some(({ warning: w }) => w.engine === 'claude' && w.pastLimit === 'billing' && Date.parse(w.resetsAt) > Date.now())
  return async (sessionId) => {
    const session = ports.sessionStore.getSession(sessionId)
    if (!session || host.isMidTurn(sessionId) || host.isStopped(sessionId)) return undefined
    const engine = sessionEngine(session)
    const reason = await engines.unavailable(engine)
    if (!reason || (engine === 'claude' && extraUsagePays())) return undefined
    return unavailableNote(engine, reason)
  }
}
