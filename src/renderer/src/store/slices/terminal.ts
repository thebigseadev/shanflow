// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InAppPlacement, OpenTerminalResult, TerminalInfo, TerminalItemRef } from '@shared/protocol'
import { trace } from '../../components/lib/trace'
import type { PlacementMode } from '../../components/lib/placement/mode'
import { showQuietly } from '../../components/dock/terminal/termHosts'
import { hiddenBySide, termDockShown, terminalOnScreen } from '../dock-visibility'
import { popoverHeld } from '../popover'
import { keepOpen } from '../keep-open'
import { type TermShown, refOf, selectionAfterRemoving, termShown } from '../term-items'
import type { Slice, StoreGet, StoreSet } from './kit'
import { usage } from '../../usage'

const api = window.api
const log = trace('store')

export type OpenTerminalFailure = Extract<OpenTerminalResult, { unavailable: true }>['reason']

export interface TerminalSlice {
  terminals: Record<string, TerminalInfo[]>
  termSel: TerminalItemRef | null
  keepTermShown(item: TermShown): void
  termAt: Exclude<InAppPlacement, 'dock'> | null
  termPop: boolean
  termBottom: boolean
  termDue: { sessionId: string; terminalId: string } | null

  loadTerminals(projectId: string): Promise<void>
  resyncTerminals(): Promise<void>
  createTerminal(sessionId: string): Promise<OpenTerminalFailure | null>
  renameTerminal(projectId: string, terminalId: string, name: string): void
  applyTerminalState(terminalId: string, patch: Partial<Pick<TerminalInfo, 'busy' | 'exit' | 'tracked'>>): void
  addTerminal(info: TerminalInfo): void
  revealAgentTerminal(sessionId: string, terminalId: string): void
  killTerminal(projectId: string, terminalId: string): void
  enterTerminal(terminalId: string): void
  enterSmartRun(runId: string): void
  backToTermList(): void
  setTermAt(placement: InAppPlacement | null): void
  showTermBottom(): void
  placeTerminal(m: PlacementMode): void
  toggleTerminalTool(): void
  closeTerminalTool(): void
}

export const createTerminalSlice: Slice<TerminalSlice> = (set, get, store) => {
  keepOpen(store, activeProject, { termSel: null }, ({ termSel }) => ({ termSel }))
  return terminalSlice(set, get)
}

const terminalSlice = (set: StoreSet, get: StoreGet): TerminalSlice => ({
  terminals: {},
  termSel: null,
  keepTermShown: (item) => {
    const sel = get().termSel
    const ref = refOf(item)
    if (sel?.kind !== ref.kind || sel.id !== ref.id) set({ termSel: ref })
  },
  termAt: null,
  termPop: false,
  termBottom: false,
  termDue: null,

  loadTerminals: async (projectId) => {
    const list = await api.listTerminals(projectId).catch(() => null)
    if (list) set((s) => ({ terminals: { ...s.terminals, [projectId]: list } }))
  },
  resyncTerminals: async () => {
    const s = get()
    const active = activeProject(s)
    const ids = new Set([...Object.keys(s.terminals), ...(active ? [active] : [])])
    await Promise.all([...ids].map((id) => s.loadTerminals(id)))
    const { terminals, termSel } = get()
    if (termSel?.kind === 'shell' && !Object.values(terminals).some((l) => l.some((t) => t.terminalId === termSel.id))) set({ termSel: null })
  },
  createTerminal: async (sessionId) => {
    log('createTerminal', { sessionId })
    const res = await api.openTerminal(sessionId, { cols: 80, rows: 24 }).catch(() => null)
    if (!res) return 'no-pty'
    if ('unavailable' in res) return res.reason
    const projectId = get().sessions.find((x) => x.id === sessionId)?.projectId
    if (projectId) await get().loadTerminals(projectId)
    get().enterTerminal(res.terminalId)
    return null
  },
  renameTerminal: (projectId, terminalId, name) => {
    log('renameTerminal', { terminalId, name })
    api.renameTerminal(terminalId, name).catch(() => {})
    set((s) => ({
      terminals: {
        ...s.terminals,
        [projectId]: (s.terminals[projectId] ?? []).map((t) =>
          t.terminalId === terminalId ? { ...t, name } : t
        )
      }
    }))
  },
  applyTerminalState: (terminalId, patch) => {
    const s = get()
    const projectId = Object.keys(s.terminals).find((k) => s.terminals[k]!.some((t) => t.terminalId === terminalId))
    if (!projectId) return void (activeProject(s) && s.loadTerminals(activeProject(s)!))
    const list = s.terminals[projectId]!.map((t) => (t.terminalId === terminalId ? { ...t, ...patch } : t))
    set({ terminals: { ...s.terminals, [projectId]: list } })
  },
  addTerminal: (info) =>
    set((s) => {
      const list = s.terminals[info.projectId] ?? []
      if (list.some((t) => t.terminalId === info.terminalId)) return s
      log('addTerminal', { terminalId: info.terminalId })
      return { terminals: { ...s.terminals, [info.projectId]: [...list, info] } }
    }),
  revealAgentTerminal: (sessionId, terminalId) => revealAgent(set, get, sessionId, terminalId),
  killTerminal: (projectId, terminalId) => {
    log('killTerminal', { terminalId })
    api.closeTerminal(terminalId).catch(() => {})
    set((s) => ({
      terminals: {
        ...s.terminals,
        [projectId]: (s.terminals[projectId] ?? []).filter((t) => t.terminalId !== terminalId)
      },
      termSel: selectionAfterRemoving(s, { kind: 'shell', id: terminalId })
    }))
  },
  enterTerminal: (terminalId) => enter(set, get, { kind: 'shell', id: terminalId }),
  enterSmartRun: (runId) => {
    usage.count('smartRun.opened')
    enter(set, get, { kind: 'run', id: runId })
  },
  backToTermList: () => set({ termSel: null, smartRunConfirm: null }),
  setTermAt: (placement) => setAt(set, get, placement),
  showTermBottom: () => toBottom(set, get),
  placeTerminal: (m) => place(set, get, m),
  toggleTerminalTool: () => {
    const s = get()
    if (hiddenBySide(s, s.termAt)) s.showSide()
    else if (terminalOnScreen(s)) s.dismissTool('terminal')
    else s.summonTool('terminal')
  },
  closeTerminalTool: () => get().dismissTool('terminal')
})

function activeProject(s: ReturnType<StoreGet>): string | undefined {
  return s.sessions.find((x) => x.id === s.activeId)?.projectId
}

function setAt(set: StoreSet, get: StoreGet, placement: InAppPlacement | null): void {
  const s = get()
  log('setTermAt', { placement })
  const shown = s.termAt === 'full' && placement !== 'full' ? termShown(s) : null
  if (shown) set({ termSel: refOf(shown) })
  if (s.termBottom) set({ termBottom: false })
  if (placement === 'dock') {
    if (s.termAt) set({ termAt: null })
    return s.revealFacet('terminal')
  }
  if (placement === null) return set({ termAt: null })
  if (termDockShown(s)) s.toggleDockCollapsed()
  if (placement === 'float') s.showSide()
  set({ termAt: placement, termPop: false })
}

function toBottom(set: StoreSet, get: StoreGet): void {
  const s = get()
  log('showTermBottom')
  const shown = s.termAt === 'full' ? termShown(s) : null
  if (termDockShown(s)) s.toggleDockCollapsed()
  set({ termAt: null, termPop: false, termBottom: true, ...(shown ? { termSel: refOf(shown) } : {}) })
}

function place(set: StoreSet, get: StoreGet, m: PlacementMode): void {
  log('placeTerminal', { m })
  const s = get()
  const shown = termShown(s)
  if (m === 'window') return void s.placeToolWindow('terminal', shown ? refOf(shown) : undefined)
  set({ termPop: m === 'popover', ...(m === 'popover' && shown ? { termSel: refOf(shown) } : {}) })
  s.summonTool('terminal', m === 'popover' ? 'dock' : m)
}

function enter(set: StoreSet, get: StoreGet, item: TerminalItemRef): void {
  log('enterTermItem', item)
  set({ termSel: item, smartRunConfirm: null })
  if (!terminalOnScreen(get())) get().summonTool('terminal')
}

function revealAgent(set: StoreSet, get: StoreGet, sessionId: string, terminalId: string): void {
  const s = get()
  if (s.activeId !== sessionId || s.view !== 'session' || s.sideHidden || inTerminalWindow(s, sessionId)) return
  showQuietly(terminalId)
  if (popoverHeld(s) && !terminalOnScreen(s)) return set({ termDue: { sessionId, terminalId } })
  if (s.termPop) return void (terminalOnScreen(s) || s.summonTool('terminal'))
  enter(set, get, { kind: 'shell', id: terminalId })
}

function inTerminalWindow(s: ReturnType<StoreGet>, sessionId: string): boolean {
  const projectId = s.sessions.find((x) => x.id === sessionId)?.projectId
  return s.toolWindows.some((w) => w.tool === 'terminal' && w.scope.kind === 'project' && w.scope.projectId === projectId)
}
