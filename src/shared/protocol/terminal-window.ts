// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PtyData, SmartRunEvent, TerminalInfo } from './terminal'

export interface TerminalItemRef {
  kind: 'shell' | 'run'
  id: string
}

export type TerminalWindowRunEvent = Extract<SmartRunEvent, { type: 'smartrun.list' | 'smartrun.output' }>

export type TerminalWindowPush =
  | { tool: 'terminal'; kind: 'roster'; terminals: TerminalInfo[] }
  | { tool: 'terminal'; kind: 'pty'; msg: PtyData }
  | { tool: 'terminal'; kind: 'smartrun'; event: TerminalWindowRunEvent }
