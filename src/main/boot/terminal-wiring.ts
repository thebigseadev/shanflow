// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PtyData, SmartRunView } from '@shared/protocol'
import type { AppPorts } from '../wiring'
import { AgentTerminals } from '../terminal/agent-terminals'
import { TerminalManager } from '../terminal/terminal-manager'
import { TerminalWindowRouter } from '../terminal/terminal-window'
import { nameTerminalRows } from '../terminal/tool-rows'

export interface TerminalWiring {
  terminalManager: TerminalManager
  terminalWindow: TerminalWindowRouter
}

export function wireTerminals(
  ports: AppPorts,
  deps: { toMain(msg: PtyData): boolean; runs(projectId: string): SmartRunView[] }
): TerminalWiring {
  const terminalWindow = new TerminalWindowRouter({
    toMain: deps.toMain,
    terminals: (): TerminalManager => terminalManager,
    runs: deps.runs
  })
  const terminalManager = new TerminalManager(ports.pty, terminalWindow)
  ports.terminals = new AgentTerminals(terminalManager, ports.sessionStore, terminalWindow)
  nameTerminalRows((terminalId) => terminalManager.nameOf(terminalId))
  return { terminalManager, terminalWindow }
}
