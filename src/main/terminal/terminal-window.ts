// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, PtyData, SmartRunView, TerminalInfo, ToolPush, ToolScope } from '@shared/protocol'
import type { ToolWindowHooks } from '../ports'
import type { TerminalHost } from './terminal-output'

export interface RoutedTerminals {
  projectOf(terminalId: string): string | undefined
  list(projectId: string): TerminalInfo[]
  detachWhere(ofProject: (projectId: string) => boolean): void
  input(raw: unknown): void
}

export interface TerminalWindowDeps {
  toMain(msg: PtyData): boolean
  terminals(): RoutedTerminals
  runs(projectId: string): SmartRunView[]
}

interface Bound {
  projectId: string
  push: (push: ToolPush) => void
}

export class TerminalWindowRouter implements TerminalHost, ToolWindowHooks {
  private bound: Bound | null = null
  private windowId: number | null = null

  public constructor(private readonly deps: TerminalWindowDeps) {}

  public emit(msg: PtyData): boolean {
    const bound = this.bound
    const inWindow = bound !== null && this.projectOfTerminal(msg.terminalId) === bound.projectId
    if (inWindow) bound.push({ tool: 'terminal', kind: 'pty', msg })
    if (inWindow && msg.kind === 'data') return true
    return this.deps.toMain(msg)
  }

  public roster(): void {
    if (this.bound) this.sendRoster(this.bound)
  }

  public opened(windowId: number, scope: ToolScope, push: (push: ToolPush) => void): void {
    if (scope.kind !== 'project') return
    const previous = this.bound
    this.windowId = windowId
    if (previous && previous.projectId !== scope.projectId) this.detachProject(previous.projectId)
    const bound = { projectId: scope.projectId, push }
    this.bound = bound
    this.detachProject(scope.projectId)
    this.sendRoster(bound)
    push({ tool: 'terminal', kind: 'smartrun', event: { type: 'smartrun.list', projectId: scope.projectId, runs: this.deps.runs(scope.projectId) } })
  }

  public closing(scope: ToolScope): void {
    if (scope.kind !== 'project' || this.bound?.projectId !== scope.projectId) return
    this.bound = null
    this.detachProject(scope.projectId)
  }

  public smartRunEvent(e: AgentEvent): void {
    const bound = this.bound
    if (!bound || (e.type !== 'smartrun.list' && e.type !== 'smartrun.output') || e.projectId !== bound.projectId) return
    bound.push({ tool: 'terminal', kind: 'smartrun', event: e })
  }

  public input(raw: unknown, senderId: number): void {
    if (this.inputAllowed(senderId, raw)) this.deps.terminals().input(raw)
  }

  public inputAllowed(senderId: number, raw: unknown): boolean {
    if (senderId !== this.windowId) return true
    const terminalId = (raw as { terminalId?: unknown } | null)?.terminalId
    return typeof terminalId === 'string' && this.viewsTerminal(terminalId)
  }

  public drawsProject(projectId: string): boolean {
    return this.bound?.projectId === projectId
  }

  private viewsTerminal(terminalId: string): boolean {
    return this.bound !== null && this.projectOfTerminal(terminalId) === this.bound.projectId
  }

  private projectOfTerminal(terminalId: string): string | undefined {
    return this.deps.terminals().projectOf(terminalId)
  }

  private detachProject(projectId: string): void {
    this.deps.terminals().detachWhere((id) => id === projectId)
  }

  private sendRoster(bound: Bound): void {
    const terminals = this.deps.terminals().list(bound.projectId)
    bound.push({ tool: 'terminal', kind: 'roster', terminals })
  }
}
