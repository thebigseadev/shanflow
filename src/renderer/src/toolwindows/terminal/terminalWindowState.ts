// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { create } from 'zustand'
import type { SmartRunView, TerminalInfo, TerminalItemRef, ToolScope } from '@shared/protocol'
import type { AppPush } from '../toolPush'
import { bindTermHosts, disposeHostsWhere, dispatchPty } from '../../components/dock/terminal/termHosts'
import type { RunPending } from '../../components/smartrun/SmartRunRowView'

const RUN_OUTPUT_CAP = 100_000

export type WindowSel = TerminalItemRef

export interface TerminalWindowState {
  scope: Extract<ToolScope, { kind: 'project' }> | null
  terminals: TerminalInfo[]
  runs: SmartRunView[]
  runOutput: Record<string, string>
  pending: Record<string, RunPending>
  sel: WindowSel | null
}

const EMPTY: TerminalWindowState = { scope: null, terminals: [], runs: [], runOutput: {}, pending: {}, sel: null }

export const useTerminalWindow = create<TerminalWindowState>(() => ({ ...EMPTY }))

const set = useTerminalWindow.setState
const get = useTerminalWindow.getState

function firstShell(s: TerminalWindowState, terminals: TerminalInfo[]): WindowSel | null {
  const own = terminals.filter((t) => t.sessionId === s.scope?.sessionId)
  const pick = own.find((t) => !t.exit) ?? own[0] ?? terminals.find((t) => !t.exit) ?? terminals[0]
  return pick ? { kind: 'shell', id: pick.terminalId } : null
}

function stillListed(sel: WindowSel | null, s: Pick<TerminalWindowState, 'terminals' | 'runs'>): boolean {
  if (!sel) return false
  return sel.kind === 'shell' ? s.terminals.some((t) => t.terminalId === sel.id) : s.runs.some((r) => r.id === sel.id)
}

function applyRoster(terminals: TerminalInfo[]): void {
  const s = get()
  const live = new Set(terminals.map((t) => t.terminalId))
  disposeHostsWhere((id) => !live.has(id))
  const keep = s.sel?.kind === 'run' || stillListed(s.sel, { terminals, runs: s.runs })
  set({ terminals, sel: keep ? s.sel : firstShell(s, terminals) })
}

function applyRuns(event: Extract<AppPush, { tool: 'terminal'; kind: 'smartrun' }>['event']): void {
  if (event.type === 'smartrun.output') {
    const out = (get().runOutput[event.runId] ?? '') + event.chunk
    return set((s) => ({ runOutput: { ...s.runOutput, [event.runId]: out.slice(-RUN_OUTPUT_CAP) } }))
  }
  const pending = { ...get().pending }
  for (const run of event.runs) {
    const p = pending[run.id]
    if ((p === 'starting' && run.status !== 'idle') || (p === 'stopping' && run.status !== 'running')) delete pending[run.id]
  }
  const s = get()
  const gone = s.sel?.kind === 'run' && !event.runs.some((r) => r.id === s.sel?.id)
  set({ runs: event.runs, pending, sel: gone ? firstShell(s, s.terminals) : s.sel })
}

export function applyTerminalPush(push: AppPush): void {
  if (push.tool !== 'terminal') return
  if (push.kind === 'bound') {
    if (push.scope.kind !== 'project' || push.scope.projectId === get().scope?.projectId) return
    disposeHostsWhere(() => true)
    return set({ ...EMPTY, scope: push.scope, sel: push.scope.focus ?? null })
  }
  if (push.kind === 'roster') return applyRoster(push.terminals)
  if (push.kind === 'pty') return dispatchPty(push.msg)
  applyRuns(push.event)
}

export function selectInWindow(sel: WindowSel): void {
  set({ sel })
}

export function markRunPending(runId: string, p: RunPending): void {
  set((s) => ({ pending: { ...s.pending, [runId]: p } }))
}

export function clearRunPending(runId: string, p: RunPending): void {
  set((s) => {
    if (s.pending[runId] !== p) return s
    const { [runId]: _p, ...pending } = s.pending
    return { pending }
  })
}

bindTermHosts({
  listen: () => {},
  state: (terminalId, patch) =>
    set((s) => ({ terminals: s.terminals.map((t) => (t.terminalId === terminalId ? { ...t, ...patch } : t)) })),
  exitOf: (terminalId) => get().terminals.find((t) => t.terminalId === terminalId)?.exit
})
