// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StoreApi } from 'zustand'
import type { ProjectId, ToolWindowTool } from '@shared/protocol'
import type { PanelFacet, State } from './types'
import { setPanelStill } from '../components/lib/placement/panelStill'
import { asideOpen } from './aside-selectors'
import { floatedFacet, fullFacets, reviewDockShown, type ShownAt } from './dock-visibility'
import { keptFile } from './slices/changes-place'
import { toolInWindow } from './tool-scope'
import { TOOL_IDS, type ToolId } from './tool-slot'

interface Panel {
  tool: PanelFacet
  at: ShownAt
  pop?: boolean
}

interface Place {
  panel: Panel | null
  n: number
}

const STAYS: readonly PanelFacet[] = ['details', 'changes', 'files', 'terminal', 'board', 'sessionMap']

const CLOSED = {
  dockCollapsed: true,
  sideTool: null,
  reviewFull: false,
  reviewFloat: false,
  reviewDocked: false,
  pendingReviewOpen: null,
  gitHistory: null,
  browserFull: false,
  browserFloat: false,
  detailsAt: null,
  filesAt: null,
  termAt: null,
  tasksAt: null,
  boardAt: null,
  sessionMapAt: null,
  messagesAt: null
} satisfies Partial<State>

const AT_FLAG = {
  details: 'detailsAt',
  files: 'filesAt',
  terminal: 'termAt',
  tasks: 'tasksAt',
  board: 'boardAt',
  sessionMap: 'sessionMapAt',
  messages: 'messagesAt'
} as const

const projectOf = (s: State): ProjectId | undefined => s.sessions.find((x) => x.id === s.activeId)?.projectId
const isProjects = (p: Panel): boolean => STAYS.includes(p.tool) && p.at !== 'full'
const same = (a: Panel | null, b: Panel | null): boolean => a?.tool === b?.tool && a?.at === b?.at && !!a?.pop === !!b?.pop

function openPanel(s: State): Panel | null {
  const full = fullFacets(s)[0]
  if (full) return { tool: full, at: 'full' }
  const float = floatedFacet(s)
  if (float) return { tool: float, at: 'float' }
  if (reviewDockShown(s)) return { tool: 'changes', at: 'dock' }
  if (s.dockCollapsed) return null
  const pop = (s.panelFacet === 'terminal' && s.termPop) || (s.panelFacet === 'browser' && s.browserPop)
  return { tool: s.panelFacet, at: 'dock', pop }
}

function outFlag({ tool, at }: Panel): Partial<State> {
  if (at === 'dock' || tool === 'asides') return {}
  if (tool === 'changes') return at === 'full' ? { reviewFull: true } : { reviewFloat: true }
  if (tool === 'browser') return at === 'full' ? { browserFull: true } : { browserFloat: true }
  return { [AT_FLAG[tool]]: at }
}

function itemFlags(s: State, { tool, at, pop = false }: Panel): Partial<State> {
  if (at === 'dock' && tool === 'terminal') return { termPop: pop, ...(pop ? { termSel: null } : {}) }
  if (at === 'dock' && tool === 'browser') return { browserPop: pop, ...(pop ? { browserOn: { ...s.browserOn, [s.activeId!]: null } } : {}) }
  const file = tool === 'changes' ? keptFile(s) : null
  return file ? { reviewDocked: at !== 'full', pendingReviewOpen: { file } } : {}
}

function asidesFloat(s: State, on: boolean): Partial<State> {
  const st = s.asides[s.activeId!]
  if (!st || (st.at === 'float') === on) return {}
  return { asides: { ...s.asides, [s.activeId!]: { ...st, at: on ? 'float' : null } } }
}

function panelFlags(s: State, p: Panel | null): Partial<State> {
  const asides = asidesFloat(s, p?.tool === 'asides' && p.at === 'float')
  if (!p) return { ...CLOSED, ...asides }
  return {
    ...CLOSED,
    ...asides,
    ...outFlag(p),
    panelFacet: p.tool,
    dockCollapsed: p.at !== 'dock',
    sideTool: TOOL_IDS.includes(p.tool as ToolId) ? (p.tool as ToolId) : null,
    ...itemFlags(s, p)
  }
}

function readDock(projectId: ProjectId): Place | null {
  try {
    const { collapsed, facet } = JSON.parse(localStorage.getItem(`dockState.${projectId}`) ?? '{}') as { collapsed?: boolean; facet?: PanelFacet }
    return collapsed === false && facet && STAYS.includes(facet) ? { panel: { tool: facet, at: 'dock' }, n: 0 } : null
  } catch {
    return null
  }
}

class PanelPlaces {
  private readonly projects = new Map<ProjectId, Place | null>()
  private readonly sessions = new Map<string, Place>()
  private n = 0

  public panelFor(s: State, projectId: ProjectId): Panel | null {
    const ours = this.projectPlace(projectId)
    const mine = this.sessions.get(s.activeId!)
    const panel = (mine && mine.n > (ours?.n ?? 0) ? mine : ours)?.panel ?? null
    return panel && toolInWindow(s, panel.tool as ToolWindowTool) ? null : panel
  }

  public note(sessionId: string, projectId: ProjectId, was: Panel | null, now: Panel | null): void {
    const ours = this.projectPlace(projectId)
    const isOurs = !!now && ours?.panel?.tool === now.tool
    const changed = now ?? was
    if (changed && isProjects(changed)) {
      const moved = isOurs && was?.tool === now.tool
      this.sessions.delete(sessionId)
      this.setProject(projectId, now && { panel: now, n: moved ? ours.n : ++this.n })
      return
    }
    this.sessions.set(sessionId, { panel: now, n: ++this.n })
    if (isOurs) this.setProject(projectId, null)
  }

  private projectPlace(projectId: ProjectId): Place | null {
    if (!this.projects.has(projectId)) this.projects.set(projectId, readDock(projectId))
    return this.projects.get(projectId)!
  }

  private setProject(projectId: ProjectId, place: Place | null): void {
    this.projects.set(projectId, place)
    const docked = place?.panel?.at === 'dock' ? { collapsed: false, facet: place.panel.tool } : { collapsed: true }
    localStorage.setItem(`dockState.${projectId}`, JSON.stringify(docked))
  }
}

export const closesForProject = (s: State): boolean => {
  const open = openPanel(s)
  return !!open && isProjects(open)
}

export function bindPanelPlaces(store: Pick<StoreApi<State>, 'getState' | 'setState' | 'subscribe'>): void {
  const places = new PanelPlaces()
  const bottoms = new Map<ProjectId, boolean>()
  let shown = openPanel(store.getState())
  let bottom = store.getState().termBottom
  let noting = false

  const note = (s: State): void => {
    const was = shown
    shown = openPanel(s)
    const projectId = projectOf(s)
    if (!projectId) return
    if (s.termBottom !== bottom) bottoms.set(projectId, s.termBottom)
    bottom = s.termBottom
    if (!same(was, shown)) places.note(s.activeId!, projectId, was, shown)
  }

  const arrive = (s: State): void => {
    const projectId = projectOf(s)
    shown = projectId ? places.panelFor(s, projectId) : null
    bottom = !!projectId && shown?.tool !== 'terminal' && !!bottoms.get(projectId)
    store.setState({ ...panelFlags(s, shown), termBottom: bottom })
  }

  store.subscribe((s, prev) => {
    if (s.activeId !== prev.activeId) {
      note(prev)
      arrive(store.getState())
      return setPanelStill(true)
    }
    const moved = !same(shown, openPanel(s)) || s.termBottom !== prev.termBottom
    if (moved || asideOpen(s) !== asideOpen(prev)) setPanelStill(false)
    if (noting || !moved) return
    noting = true
    queueMicrotask(() => {
      noting = false
      note(store.getState())
    })
  })
}
