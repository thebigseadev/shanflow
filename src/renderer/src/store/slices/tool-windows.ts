// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlaceToolResult, TerminalItemRef, ToolPlaced, ToolWindowState, ToolWindowTool, ViewerWindowState } from '@shared/protocol'
import { trace } from '../../components/lib/trace'
import { runToolAct } from '../tool-acts'
import { seedTasksWindow } from './tasks-surface'
import { viewerProject } from './glance'
import { sameScope, toolInWindow, toolScope, viewerOpen, windowHolds } from '../tool-scope'
import type { EventHandlers, Slice, StoreGet } from './kit'
import { getT } from '../../i18n'

const api = window.api
const log = trace('store')

export interface ToolWindowsSlice {
  toolWindows: ToolWindowState[]
  viewerWindows: ViewerWindowState[]
  hydrateToolWindows(): Promise<void>
  placeToolWindow(tool: ToolWindowTool, focus?: TerminalItemRef): Promise<PlaceToolResult>
  pressHeldTool(tool: ToolWindowTool): boolean
}

export const createToolWindowsSlice: Slice<ToolWindowsSlice> = (set, get) => ({
  toolWindows: [],
  viewerWindows: [],

  hydrateToolWindows: async () => {
    const windows = await api.getToolWindows()
    set({ toolWindows: windows })
  },
  placeToolWindow: async (tool, focus) => {
    const scope = toolScope(get(), tool)
    if (!scope) return { ok: false, reason: getT()('chrome.toolWindow.noSession') }
    const res = await api.placeTool(tool, focus && scope.kind === 'project' ? { ...scope, focus } : scope, 'window')
    log('placeToolWindow', { tool, ok: res.ok })
    return res
  },
  pressHeldTool: (tool) => {
    const s = get()
    if (!toolInWindow(s, tool) && viewerOpen(s, tool)) {
      log('raiseViewerWindow', { tool })
      if (tool === 'files') void api.openFileViewer({ project: viewerProject(s) })
      else void s.openReviewWindow()
      return true
    }
    if (!toolInWindow(s, tool)) return false
    log('pressToolWindow', { tool })
    const back = s.placements[tool]
    void api.pressToolWindow(tool, back === 'bottom' ? undefined : back)
    return true
  }
})

async function bringBack(get: StoreGet, { tool, scope, placement }: ToolPlaced): Promise<void> {
  const here = toolScope(get(), tool)
  if (!here || !sameScope(here, scope)) await get().openSession(scope.sessionId)
  get().summonTool(tool, placement)
}

async function afterChange(get: StoreGet, placed: ToolPlaced | undefined, terminalLeft: boolean): Promise<void> {
  if (terminalLeft) await get().resyncTerminals()
  if (placed) await bringBack(get, placed)
}

export const toolWindowsEvents: EventHandlers<'toolWindows.changed' | 'toolWindows.act' | 'toolWindows.viewers'> = {
  'toolWindows.viewers': (set, _get, e) => set({ viewerWindows: e.open }),
  'toolWindows.changed': (set, get, e) => {
    const before = get().toolWindows
    set({ toolWindows: e.windows })
    for (const w of e.windows) {
      const isNew = !before.some((b) => b.tool === w.tool && sameScope(b.scope, w.scope))
      if (isNew && w.tool === 'tasks') seedTasksWindow(get(), w)
      if (isNew && windowHolds(get(), w)) get().dismissTool(w.tool)
    }
    const terminalLeft = before.some((b) => b.tool === 'terminal') && !e.windows.some((w) => w.tool === 'terminal')
    if (e.placed || terminalLeft) void afterChange(get, e.placed, terminalLeft)
  },
  'toolWindows.act': (set, get, e) => {
    void runToolAct(set, get, e.act)
  }
}
