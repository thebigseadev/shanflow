// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ToolScope, ToolWindowState, ToolWindowTool } from '@shared/protocol'
import type { State } from './types'

type ScopeState = Pick<State, 'activeId' | 'sessions'>

export const PROJECT_TOOLS: readonly ToolWindowTool[] = ['files', 'terminal', 'board', 'sessionMap']

export function toolScope(s: ScopeState, tool: ToolWindowTool): ToolScope | null {
  const sessionId = s.activeId
  if (!sessionId) return null
  if (!PROJECT_TOOLS.includes(tool)) return { kind: 'session', sessionId }
  const projectId = s.sessions.find((x) => x.id === sessionId)?.projectId
  return projectId ? { kind: 'project', projectId, sessionId } : null
}

export function sameScope(a: ToolScope, b: ToolScope): boolean {
  if (a.kind === 'project') return b.kind === 'project' && a.projectId === b.projectId
  return b.kind === 'session' && a.sessionId === b.sessionId
}

export function windowHolds(s: ScopeState & Pick<State, 'toolWindows'>, w: ToolWindowState): boolean {
  const here = toolScope(s, w.tool)
  return here != null && sameScope(here, w.scope)
}

export function toolInWindow(s: ScopeState & Pick<State, 'toolWindows'>, tool: ToolWindowTool): boolean {
  return s.toolWindows.some((w) => w.tool === tool && windowHolds(s, w))
}

export function viewerOpen(s: ScopeState & Pick<State, 'viewerWindows'>, tool: ToolWindowTool): boolean {
  const here = toolScope(s, tool)
  const of = here?.kind === 'project' ? here.projectId : here?.sessionId
  return s.viewerWindows.some((v) => v.tool === tool && (v.of === null || v.of === of))
}

export function windowElsewhere(s: ScopeState & Pick<State, 'toolWindows' | 'viewerWindows' | 'projects'>, tool: ToolWindowTool): string | undefined {
  if (railHeld(s, tool)) return undefined
  const scope = s.toolWindows.find((w) => w.tool === tool)?.scope
  const of = scope ? (scope.kind === 'project' ? scope.projectId : scope.sessionId) : s.viewerWindows.find((v) => v.tool === tool)?.of
  return s.projects.find((p) => p.id === of)?.name ?? s.sessions.find((x) => x.id === of)?.title
}

export function railHeld(s: ScopeState & Pick<State, 'toolWindows' | 'viewerWindows'>, tool: ToolWindowTool): boolean {
  return toolInWindow(s, tool) || viewerOpen(s, tool)
}
