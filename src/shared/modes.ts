// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { capsOf } from './engines'
import type { AgentEngine, PermissionMode } from './protocol'

const offered = (engine: AgentEngine, mode: PermissionMode): boolean => capsOf(engine).modes.includes(mode)

export const askMode = (engine: AgentEngine): PermissionMode => (offered(engine, 'default') ? 'default' : 'acceptEdits')

export const runMode = (engine: AgentEngine, mode: PermissionMode): PermissionMode => (offered(engine, mode) ? mode : askMode(engine))

export function modeOnto(from: AgentEngine, to: AgentEngine, mode: PermissionMode): PermissionMode {
  const ran = runMode(from, mode)
  return ran === askMode(from) ? askMode(to) : runMode(to, ran)
}

interface EngineMode {
  engine: AgentEngine
  mode: PermissionMode
}

export function switchedMode(first: EngineMode, now: EngineMode, to: AgentEngine): PermissionMode {
  const from = now.mode === modeOnto(first.engine, now.engine, first.mode) ? first : now
  return modeOnto(from.engine, to, from.mode)
}

export function modeName(engine: AgentEngine, mode: PermissionMode): PermissionMode {
  const shown = runMode(engine, mode)
  return shown === askMode(engine) ? 'default' : shown
}
