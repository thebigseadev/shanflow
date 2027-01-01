// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEngine,
  Group,
  GroupId,
  GroupRejectReason,
  Project,
  ProjectId,
  ProjectLink,
  SessionId,
  UsageDimValue,
  Workspace,
  WorkspaceId
} from '@shared/protocol'
import { DEFAULT_WORKSPACE_ID } from '@shared/protocol'
import { forgetSessions } from '../forget-sessions'
import { isPinned } from '../pins'
import { arrangedOrder, manualSeeds, shownTopIds } from '../session-sort'
import { trace } from '../../components/lib/trace'
import type { EventHandlers, Slice, StoreGet, StoreSet } from './kit'
import { keptIds } from '../kept-ids'
import { workspaceEdits, type WorkspaceEdits } from './workspace-edits'
import { folderTrust, type FolderTrustSlice } from './folder-trust'
import { usage } from '../../usage'

const api = window.api
const log = trace('store')

export interface WorkspaceSlice extends WorkspaceEdits, FolderTrustSlice {
  projects: Project[]
  projectLinks: ProjectLink[]
  groups: Group[]
  namingGroupId: GroupId | null
  workspaces: Workspace[]
  activeWorkspaceId: WorkspaceId
  lastSessionByWorkspace: Record<string, string>
  selectedProjectId: ProjectId | null
  expanded: Record<string, boolean>
  scanning: Record<string, boolean>
  groupCollapsed: Record<string, true>
  sidebarFilter: string | null
  firstRun: boolean
  playgroundPicked: boolean

  addProject(): Promise<void>
  addProjectsAt(paths: string[]): Promise<void>
  openFirstRunForm(ready: readonly AgentEngine[]): void
  pickPlayground(): void
  ensurePlayground(): Promise<Project>
  selectProject(id: ProjectId): void
  toggleProject(id: ProjectId): void
  toggleGroupCollapsed(id: string): void
  setSidebarFilter(text: string | null): void
  renameProject(id: ProjectId, name: string): Promise<void>
  removeProject(id: ProjectId): Promise<void>
  setProjectLinks(projectId: ProjectId, partnerIds: ProjectId[]): Promise<void>
  switchWorkspace(id: WorkspaceId, sessionId?: string): void
  createWorkspace(name: string): Promise<void>
  removeWorkspace(id: WorkspaceId): Promise<void>
  reorderSessions(projectId: ProjectId, orderedIds: SessionId[]): void
  moveSessionToProject(sessionId: SessionId, targetProjectId: ProjectId): void
  createGroup(projectId: ProjectId, name: string): Promise<GroupRejectReason | undefined>
  putOnTop(projectId: ProjectId, id: string): void
  arrangeTop(projectId: ProjectId, shown: string[]): void
  setNamingGroup(groupId: GroupId | null): void
  renameGroup(groupId: GroupId, name: string): Promise<GroupRejectReason | undefined>
  removeGroup(groupId: GroupId): Promise<void>
  saveTopOrder(projectId: ProjectId, orderedIds: string[]): void
  seedManualOrder(): void
  assignSessionToGroup(
    sessionId: SessionId,
    groupId: GroupId | null
  ): Promise<GroupRejectReason | undefined>
}

function listed(set: StoreSet, get: StoreGet, project: Project, via: UsageDimValue<'via'>): void {
  log('api.addProject.ok', { projectId: project.id, via })
  if (!get().projects.some((p) => p.id === project.id)) usage.count('project.added', { via })
  set((s) => ({
    projects: s.projects.some((p) => p.id === project.id)
      ? s.projects
      : [...s.projects, project].sort((a, b) => a.name.localeCompare(b.name)),
    selectedProjectId: project.id,
    playgroundPicked: false,
    expanded: { ...s.expanded, [project.id]: true },
    scanning: via === 'playground' ? s.scanning : { ...s.scanning, [project.id]: true },
    view: s.view === 'firstrun' ? 'new' : s.view
  }))
}

async function addFolders(set: StoreSet, get: StoreGet, via: UsageDimValue<'via'>, paths?: string[]): Promise<void> {
  const { projects, ask } = await api.addProject(paths)
  for (const project of projects) listed(set, get, project, via)
  const trusted = ask ? await api.answerFolderTrust(ask.id, await get().askFolderTrust(ask)) : []
  for (const project of trusted) listed(set, get, project, via)
  const last = trusted.at(-1) ?? projects.at(-1)
  if (last) enterWorkspace(set, get, last.workspaceId)
}

function enterWorkspace(set: StoreSet, get: StoreGet, id: WorkspaceId): void {
  const s = get()
  if (id === s.activeWorkspaceId) return
  const lastSessionByWorkspace =
    s.view === 'session' && s.activeId
      ? { ...s.lastSessionByWorkspace, [s.activeWorkspaceId]: s.activeId }
      : s.lastSessionByWorkspace
  set({ activeWorkspaceId: id, lastSessionByWorkspace })
  void api.saveWorkspaceTabs({ openIds: s.workspaces.map((w) => w.id), activeId: id })
}

function dropProject(set: StoreSet, get: StoreGet, id: ProjectId): void {
  forgetSessions(set, get, new Set(get().sessions.filter((x) => x.projectId === id).map((x) => x.id)))
  set((s) => {
    const runIds = (s.smartRuns[id] ?? []).map((r) => r.id)
    const smartRunNarrative = { ...s.smartRunNarrative }
    const smartRunOutput = { ...s.smartRunOutput }
    const smartRunPending = { ...s.smartRunPending }
    for (const rid of runIds) {
      delete smartRunNarrative[rid]
      delete smartRunOutput[rid]
      delete smartRunPending[rid]
    }
    const { [id]: _runs, ...smartRuns } = s.smartRuns
    const { [id]: _board, ...boards } = s.boards
    return {
      projects: s.projects.filter((p) => p.id !== id),
      projectLinks: s.projectLinks.filter((l) => l.a !== id && l.b !== id),
      groups: s.groups.filter((g) => g.projectId !== id),
      smartRuns,
      boards,
      smartRunNarrative,
      smartRunOutput,
      smartRunPending
    }
  })
}

export const createWorkspaceSlice: Slice<WorkspaceSlice> = (set, get, store) => ({
  ...workspaceEdits(set, get),
  ...folderTrust(set, get),
  projects: [],
  projectLinks: [],
  groups: [],
  namingGroupId: null,
  workspaces: [],
  activeWorkspaceId: DEFAULT_WORKSPACE_ID,
  lastSessionByWorkspace: {},
  selectedProjectId: null,
  expanded: keptIds(store, 'sidebarOpenProjects', (s) => s.expanded),
  scanning: {},
  groupCollapsed: keptIds(store, 'sidebarFoldedGroups', (s) => s.groupCollapsed),
  sidebarFilter: null,
  firstRun: false,
  playgroundPicked: false,

  async addProject() {
    log('api.addProject')
    await addFolders(set, get, 'picker')
  },

  addProjectsAt: (paths) => addFolders(set, get, 'drop', paths),

  openFirstRunForm: (ready) => {
    log('first-run-form', { ready: ready.join(',') })
    if (ready.length === 1 && ready[0] !== get().newSessionEngine) get().setNewSessionEngine(ready[0]!)
    set({ view: 'new', firstRun: true, playgroundPicked: true, selectedProjectId: null, newPlace: null })
  },

  pickPlayground: () => set({ playgroundPicked: true, newPlace: null }),

  ensurePlayground: async () => {
    const project = await api.ensurePlayground()
    listed(set, get, project, 'playground')
    return project
  },

  selectProject(id) {
    log('selectProject', { projectId: id })
    set({ selectedProjectId: id, playgroundPicked: false })
  },

  toggleProject(id) {
    set((s) => ({ expanded: { ...s.expanded, [id]: !s.expanded[id] } }))
  },

  toggleGroupCollapsed: (id) =>
    set((s) => {
      const { [id]: shut, ...rest } = s.groupCollapsed
      return { groupCollapsed: shut ? rest : { ...rest, [id]: true } }
    }),

  setSidebarFilter: (sidebarFilter) => set({ sidebarFilter }),

  async renameProject(id, name) {
    if (!name.trim()) return
    await api.renameProject(id, name.trim())
    set((s) => ({
      projects: s.projects.map((p) => (p.id === id ? { ...p, name: name.trim() } : p))
    }))
  },

  async removeProject(id) {
    await api.removeProject(id)
    dropProject(set, get, id)
    if (get().projects.length === 0) set({ view: 'firstrun' })
  },

  switchWorkspace(id, sessionId) {
    const s = get()
    if (id === s.activeWorkspaceId) return
    enterWorkspace(set, get, id)

    const remembered = sessionId ?? s.lastSessionByWorkspace[id]
    const session = remembered ? s.sessions.find((x) => x.id === remembered) : undefined
    const project = session && s.projects.find((p) => p.id === session.projectId)
    if (session && project && project.workspaceId === id) {
      void get().openSession(session.id)
      return
    }
    const first = s.projects.find((p) => p.workspaceId === id)
    set({
      selectedProjectId: first?.id ?? null,
      playgroundPicked: false,
      view: 'new',
      activeId: null,
      agentStack: []
    })
  },

  async createWorkspace(name) {
    const ws = await api.createWorkspace(name)
    usage.count('workspace.created')
    set((s) => ({ workspaces: [...s.workspaces, ws] }))
    get().switchWorkspace(ws.id)
  },

  async removeWorkspace(id) {
    if (id === DEFAULT_WORKSPACE_ID) return
    const leaving = get().projects.filter((p) => p.workspaceId === id)
    const tabs = await api.removeWorkspace(id)
    for (const p of leaving) dropProject(set, get, p.id)
    set((s) => ({ workspaces: s.workspaces.filter((w) => w.id !== id) }))
    if (get().activeWorkspaceId === id) get().switchWorkspace(tabs.activeId)
    if (get().projects.length === 0) set({ view: 'firstrun' })
  },

  async setProjectLinks(projectId, partnerIds) {
    log('api.setProjectLinks', { projectId, partners: partnerIds.length })
    const links = await api.setProjectLinks(projectId, partnerIds)
    set({ projectLinks: links })
  },

  reorderSessions: (projectId, orderedIds) => {
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === projectId ? { ...p, sessionOrder: orderedIds } : p
      )
    }))
    api.saveSessionOrder(projectId, orderedIds).catch(() => {})
  },

  moveSessionToProject: (sessionId, targetProjectId) => {
    const st = get()
    const target = st.projects.find((p) => p.id === targetProjectId)
    const session = st.sessions.find((s) => s.id === sessionId)
    if (!target || !session || session.projectId === targetProjectId) return
    if (session.parentId || st.sessions.some((s) => s.parentId === sessionId)) return
    const fromId = session.projectId
    set((s) => ({
      sessions: s.sessions.map((x) =>
        x.id === sessionId
          ? { ...x, projectId: targetProjectId, projectPath: target.path, groupId: undefined }
          : x
      ),
      projects: s.projects.map((p) => {
        if (p.id === fromId)
          return { ...p, sessionOrder: p.sessionOrder?.filter((id) => id !== sessionId) }
        if (p.id === targetProjectId && p.sessionOrder)
          return { ...p, sessionOrder: [...p.sessionOrder, sessionId] }
        return p
      }),
      expanded: { ...s.expanded, [targetProjectId]: true }
    }))
    api.moveSession(sessionId, targetProjectId).catch(() => void get().refreshSessions())
  },

  async createGroup(projectId, name) {
    const res = await api.createGroup(projectId, name)
    if (!res.ok) return res.reason
    usage.count('group.created')
    set((s) => ({ groups: [...s.groups, res.group] }))
    get().putOnTop(projectId, res.group.id)
    return undefined
  },

  arrangeTop: (projectId, shown) => {
    const s = get()
    const stored = s.projects.find((p) => p.id === projectId)?.groupOrder
    const pinned = new Set(s.sessions.filter(isPinned).map((x) => x.id))
    s.saveTopOrder(projectId, arrangedOrder(stored, shown, s.sessionSort === 'none', pinned))
  },

  putOnTop: (projectId, id) => {
    const s = get()
    const project = s.projects.find((p) => p.id === projectId)
    if (!project) return
    const rest = s.sessionSort === 'none' ? shownTopIds(s, project, 'none') : (project.groupOrder ?? [])
    s.saveTopOrder(projectId, [id, ...rest.filter((x) => x !== id)])
  },

  setNamingGroup: (groupId) => {
    set({ namingGroupId: groupId })
  },

  async renameGroup(groupId, name) {
    const res = await api.renameGroup(groupId, name)
    if (!res.ok) return res.reason
    set((s) => ({ groups: s.groups.map((g) => (g.id === groupId ? res.group : g)) }))
    return undefined
  },

  async removeGroup(groupId) {
    set((s) => ({
      groups: s.groups.filter((g) => g.id !== groupId),
      sessions: s.sessions.map((x) => (x.groupId === groupId ? { ...x, groupId: undefined } : x))
    }))
    await api.removeGroup(groupId).catch(() => {})
  },

  seedManualOrder: () => {
    const s = get()
    for (const [id, order] of manualSeeds(s, s.sessionSort)) s.saveTopOrder(id, order)
  },

  saveTopOrder: (projectId, orderedIds) => {
    set((s) => ({
      projects: s.projects.map((p) => (p.id === projectId ? { ...p, groupOrder: orderedIds } : p))
    }))
    api.saveGroupOrder(projectId, orderedIds).catch(() => {})
  },

  async assignSessionToGroup(sessionId, groupId) {
    const res = await api.assignSessionToGroup(sessionId, groupId)
    if (!res.ok) return res.reason
    set((s) => ({
      sessions: s.sessions.map((x) =>
        x.id === sessionId ? { ...x, groupId: groupId ?? undefined } : x
      )
    }))
    return undefined
  }
})

export const workspaceEvents: EventHandlers<'project.scanned'> = {
  'project.scanned': (set, get, e) => {
    get().refreshSessions()
    set((s) => {
      const { [e.projectId]: _, ...rest } = s.scanning
      return { scanning: rest }
    })
  }
}
