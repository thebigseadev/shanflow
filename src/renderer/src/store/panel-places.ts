// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { StoreApi } from 'zustand'
import type { ProjectId, ToolWindowTool } from '@shared/protocol'
import type { PanelFacet, State } from './types'
import { setPanelStill } from '../components/lib/placement/panelStill'
import { floatedFacet, fullFacets, reviewDockShown, type ShownAt } from './dock-visibility'
import { openPopover, ownPopover } from './popover'
import { keptFile } from './slices/changes-place'
import { toolInWindow } from './tool-scope'
import { termShown } from './term-items'
import { TOOL_IDS, type ToolId } from './tool-slot'

interface Panel {
  tool: PanelFacet
  at: ShownAt | 'popover'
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

export function openPanel(s: State): Panel | null {
  const full = fullFacets(s)[0]
  if (full) return { tool: full, at: 'full' }
  const float = floatedFacet(s)
  if (float) return { tool: float, at: 'float' }
  if (reviewDockShown(s)) return { tool: 'changes', at: 'dock' }
  if (s.dockCollapsed) return null
  const pop = (s.panelFacet === 'terminal' && s.termPop) || (s.panelFacet === 'browser' && s.browserPop)
  return { tool: s.panelFacet, at: 'dock', pop }
}

function popoverPanel(s: State): Panel | null {
  const tool = ownPopover(s)
  return tool && { tool, at: 'popover' }
}

function outFlag({ tool, at }: Panel): Partial<State> {
  if (at === 'dock' || tool === 'asides') return {}
  if (tool === 'changes') return at === 'full' ? { reviewFull: true } : { reviewFloat: true }
  if (tool === 'browser') return at === 'full' ? { browserFull: true } : { browserFloat: true }
  return { [AT_FLAG[tool]]: at }
}

function itemFlags(s: State, { tool, at, pop = false }: Panel): Partial<State> {
  if (at === 'dock' && tool === 'terminal') return { termPop: pop }
  if (at === 'dock' && tool === 'browser') return { browserPop: pop }
  const file = tool === 'changes' ? keptFile(s) : null
  return file ? { reviewDocked: at !== 'full', pendingReviewOpen: { file } } : {}
}

function asidesFlag(s: State, open: (Panel | null)[]): Partial<State> {
  const st = s.asides[s.activeId!]
  const at = open.find((p) => p?.tool === 'asides' && p.at !== 'dock')?.at as 'float' | 'popover' | undefined
  if (!st || st.at === (at ?? null)) return {}
  return { asides: { ...s.asides, [s.activeId!]: { ...st, at: at ?? null } } }
}

function panelFlags(s: State, p: Panel | null, popover: Panel | null): Partial<State> {
  const over = { ...CLOSED, ...asidesFlag(s, [p, popover]), ...(popover && outFlag(popover)) }
  if (!p) return over
  return {
    ...over,
    ...outFlag(p),
    panelFacet: p.tool,
    dockCollapsed: p.at !== 'dock',
    sideTool: TOOL_IDS.includes(p.tool as ToolId) ? (p.tool as ToolId) : null,
    ...itemFlags(s, p)
  }
}

function newerOnly(s: State, shown: Panel | null, over: Panel | null): { over: Panel | null; browserOn: State['browserOn'] } {
  const kept = { over, browserOn: s.browserOn }
  if (!over || !shown?.pop) return kept
  if (shown.tool === 'terminal') return termShown(s) ? { ...kept, over: null } : kept
  return { over, browserOn: { ...s.browserOn, [s.activeId!]: null } }
}

function readDock(projectId: ProjectId): Place | null {
  try {
    const { collapsed, facet } = JSON.parse(localStorage.getItem(`dockState.${projectId}`) ?? '{}') as { collapsed?: boolean; facet?: PanelFacet }
    return collapsed === false && facet && STAYS.includes(facet) ? { panel: { tool: facet, at: 'dock' }, n: 0 } : null
  } catch {
    return null
  }
}

const saveDock = (projectId: ProjectId, docked: { collapsed: boolean; facet?: PanelFacet }): void =>
  localStorage.setItem(`dockState.${projectId}`, JSON.stringify(docked))

export const forgetDocked = (projectId: ProjectId): void => saveDock(projectId, { collapsed: true })

let opened = 0

class PanelPlaces {
  private readonly projects = new Map<ProjectId, Place | null>()
  private readonly sessions = new Map<string, Place>()

  public constructor(private readonly saved: boolean) {}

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
      this.setProject(projectId, now && { panel: now, n: moved ? ours.n : ++opened })
      return
    }
    this.sessions.set(sessionId, { panel: now, n: ++opened })
    if (isOurs) this.setProject(projectId, null)
  }

  private projectPlace(projectId: ProjectId): Place | null {
    if (!this.projects.has(projectId)) this.projects.set(projectId, this.saved ? readDock(projectId) : null)
    return this.projects.get(projectId)!
  }

  private setProject(projectId: ProjectId, place: Place | null): void {
    this.projects.set(projectId, place)
    if (!this.saved) return
    saveDock(projectId, place?.panel?.at === 'dock' ? { collapsed: false, facet: place.panel.tool } : { collapsed: true })
  }
}

let arriving = false

export const memoryDecides = (): boolean => arriving

export const closesForProject = (s: State): boolean => {
  const open = openPanel(s)
  return !!open && isProjects(open)
}

export function bindPanelPlaces(store: Pick<StoreApi<State>, 'getState' | 'setState' | 'subscribe'>): void {
  const places = new PanelPlaces(true)
  const popovers = new PanelPlaces(false)
  const bottoms = new Map<ProjectId, boolean>()
  let shown = openPanel(store.getState())
  let over = popoverPanel(store.getState())
  let bottom = store.getState().termBottom
  let noting = false

  const moved = (s: State): boolean => !same(shown, openPanel(s)) || !same(over, popoverPanel(s)) || s.termBottom !== bottom

  const note = (s: State): void => {
    const [was, wasOver] = [shown, over]
    shown = openPanel(s)
    over = popoverPanel(s)
    const projectId = projectOf(s)
    if (!projectId) return
    if (s.termBottom !== bottom) bottoms.set(projectId, s.termBottom)
    bottom = s.termBottom
    if (!same(was, shown)) places.note(s.activeId!, projectId, was, shown)
    if (!same(wasOver, over)) popovers.note(s.activeId!, projectId, wasOver, over)
  }

  const arrive = (s: State): void => {
    const projectId = projectOf(s)
    shown = projectId ? places.panelFor(s, projectId) : null
    const newer = newerOnly(s, shown, projectId ? popovers.panelFor(s, projectId) : null)
    over = newer.over
    bottom = !!projectId && shown?.tool !== 'terminal' && !!bottoms.get(projectId)
    arriving = true
    store.setState({ ...panelFlags(s, shown, over), termBottom: bottom, browserOn: newer.browserOn })
    arriving = false
  }

  store.subscribe((s, prev) => {
    if (s.activeId !== prev.activeId) {
      note(prev)
      arrive(store.getState())
      return setPanelStill(true)
    }
    if (arriving) return
    const change = moved(s)
    if (change || openPopover(s) !== openPopover(prev)) setPanelStill(false)
    if (noting || !change) return
    noting = true
    queueMicrotask(() => {
      noting = false
      note(store.getState())
    })
  })
}
