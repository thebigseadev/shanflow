// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionMode, Session } from '@shared/protocol'
import type { AgentRun, Ports } from '../ports'
import type { RunStatusReader } from './run-status'
import { busy } from './warm/warm-park'

export interface LiveModes {
  runs: Pick<RunStatusReader, 'liveRun' | 'parkedRun' | 'runningIds' | 'parkedSessionIds'>
  sessions: Pick<Ports['sessionStore'], 'getSession'>
  modeOf(session: Session): PermissionMode
}

interface WorkingRun {
  id: string
  run: AgentRun
  was: PermissionMode
}

export function saveWithLiveModes<T>(modes: LiveModes, save: () => T): T {
  const working = workingRuns(modes)
  const saved = save()
  for (const { id, run, was } of working) {
    const session = modes.sessions.getSession(id)
    const mode = session && modes.modeOf(session)
    if (mode && mode !== was) void run.applyLiveMode?.(mode)
  }
  return saved
}

function workingRuns({ runs, sessions, modeOf }: LiveModes): WorkingRun[] {
  return [...runs.runningIds(), ...runs.parkedSessionIds()].flatMap((id) => {
    const parked = runs.parkedRun(id)
    const run = runs.liveRun(id) ?? (parked && busy(parked) ? parked : undefined)
    const session = sessions.getSession(id)
    return run && session ? [{ id, run, was: modeOf(session) }] : []
  })
}

export function applySessionMode(
  ports: Pick<Ports, 'sessionStore' | 'settings'>,
  liveRun: (id: string) => AgentRun | undefined,
  id: string,
  mode: PermissionMode
): void {
  if (ports.sessionStore.getSession(id)?.readOnly) return
  ports.settings.saveSessionOptions(id, { permissionMode: mode })
  void liveRun(id)?.applyLiveMode?.(mode)
}
