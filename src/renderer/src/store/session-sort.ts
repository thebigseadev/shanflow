// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Group, Project, ProjectId, ProjectWorktree, Session, SessionSort } from '@shared/protocol'

export function sortSessions(
  sessions: Session[],
  mode: SessionSort = 'time',
  order?: string[]
): Session[] {
  const list = [...sessions]
  switch (mode) {
    case 'alpha':
      return list.sort((a, b) => a.title.localeCompare(b.title))
    case 'none': {
      const rank = new Map((order ?? []).map((id, i) => [id, i]))
      return list.sort((a, b) => {
        const ra = rank.get(a.id)
        const rb = rank.get(b.id)
        if (ra !== undefined && rb !== undefined) return ra - rb
        if (ra !== undefined) return 1
        if (rb !== undefined) return -1
        return b.createdAt - a.createdAt
      })
    }
    case 'time':
    default:
      return list.sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  }
}

export function sessionsForProject(
  sessions: Session[],
  projectId: string,
  mode: SessionSort = 'time',
  order?: string[]
): Session[] {
  return sortSessions(
    sessions.filter((s) => s.projectId === projectId),
    mode,
    order
  )
}

export function projectsForWorkspace(projects: Project[], workspaceId: string): Project[] {
  return projects.filter((p) => p.workspaceId === workspaceId)
}

export function arrangedProjects(projects: Project[], order: readonly ProjectId[] | undefined): Project[] {
  if (!order) return projects
  const list = order.flatMap((id) => projects.find((p) => p.id === id) ?? [])
  for (const p of projects.filter((x) => !order.includes(x.id))) {
    const at = list.findIndex((x) => x.name.localeCompare(p.name) > 0)
    list.splice(at < 0 ? list.length : at, 0, p)
  }
  return list
}

export function groupsForProject(groups: Group[], projectId: string, order?: string[]): Group[] {
  const inProject = groups.filter((g) => g.projectId === projectId)
  if (!order?.length) return inProject.sort((a, b) => a.createdAt - b.createdAt)
  const rank = new Map(order.map((id, i) => [id, i]))
  return inProject.sort((a, b) => {
    const ra = rank.get(a.id)
    const rb = rank.get(b.id)
    if (ra != null && rb != null) return ra - rb
    if (ra != null) return -1
    if (rb != null) return 1
    return a.createdAt - b.createdAt
  })
}

export function inListedWorktree(
  s: { worktrees: Record<string, readonly ProjectWorktree[]> },
  session: Pick<Session, 'projectId' | 'worktree'>
): boolean {
  const path = session.worktree?.path
  return !!path && !!s.worktrees[session.projectId]?.some((w) => w.path === path)
}

type BandNames = { groups: readonly Group[]; worktrees: Record<string, readonly ProjectWorktree[]> }

export function bandNameTaken(s: BandNames, projectId: string, name: string): boolean {
  const folded = name.toLowerCase()
  return [...s.groups.filter((g) => g.projectId === projectId), ...(s.worktrees[projectId] ?? [])].some((x) => x.name.toLowerCase() === folded)
}

export function freeBandName(s: BandNames, projectId: string, next: (n: number) => string): string {
  let n = 1
  while (bandNameTaken(s, projectId, next(n))) n++
  return next(n)
}

export type Band =
  | { kind: 'group'; id: string; group: Group; sessions: Session[] }
  | { kind: 'worktree'; id: string; worktree: ProjectWorktree; sessions: Session[] }

export function sessionBands(a: {
  sessions: Session[]
  groups: Group[]
  worktrees: readonly ProjectWorktree[]
  project: Pick<Project, 'id' | 'sessionOrder' | 'groupOrder'>
  mode?: SessionSort
}): { bands: Band[]; ungrouped: Session[] } {
  const { project } = a
  const inProject = sessionsForProject(a.sessions, project.id, a.mode, project.sessionOrder)
  const rank = new Map((project.groupOrder ?? []).map((id, i) => [id, i]))
  const items = [
    ...a.groups.filter((g) => g.projectId === project.id).map((g) => ({ id: g.id as string, at: g.createdAt, g })),
    ...a.worktrees.filter((w) => w.projectId === project.id).map((w) => ({ id: w.path, at: w.createdAt, w }))
  ].sort((x, y) => (rank.get(x.id) ?? Infinity) - (rank.get(y.id) ?? Infinity) || x.at - y.at)
  const paths = new Set(a.worktrees.map((w) => w.path))
  const groupIds = new Set(a.groups.map((g) => g.id as string))
  const bands = items.map((it): Band =>
    'g' in it
      ? { kind: 'group', id: it.id, group: it.g, sessions: inProject.filter((s) => s.groupId === it.id && !paths.has(s.worktree?.path ?? '')) }
      : { kind: 'worktree', id: it.id, worktree: it.w, sessions: inProject.filter((s) => s.worktree?.path === it.id) }
  )
  const ungrouped = inProject.filter((s) => !paths.has(s.worktree?.path ?? '') && !groupIds.has(s.groupId ?? ''))
  return { bands, ungrouped }
}

export type TopItem = Band | { kind: 'session'; id: string; session: Session }

export function topLevel(bands: Band[], ungrouped: Session[], order: readonly string[] | undefined, manual: boolean): TopItem[] {
  const rows = ungrouped.map((s): TopItem => ({ kind: 'session', id: s.id, session: s }))
  if (!manual) return [...bands, ...rows]
  const rank = new Map((order ?? []).map((id, i) => [id, i]))
  const placed = [...bands, ...rows.filter((r) => rank.has(r.id))].sort(
    (a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity)
  )
  return [...rows.filter((r) => !rank.has(r.id)), ...placed]
}

export function arrangedOrder(
  stored: readonly string[] | undefined,
  shown: string[],
  manual: boolean,
  pinned: ReadonlySet<string> = new Set()
): string[] {
  const here = new Set(shown)
  const kept = (stored ?? []).filter((id) => !manual || here.has(id) || pinned.has(id))
  const slots = [...kept, ...shown.filter((id) => !kept.includes(id))]
  let i = 0
  return slots.map((id) => (here.has(id) ? shown[i++]! : id))
}

export function shownTopIds(
  s: { sessions: Session[]; groups: Group[]; worktrees: Record<string, readonly ProjectWorktree[]> },
  project: Pick<Project, 'id' | 'sessionOrder' | 'groupOrder'>,
  mode: SessionSort
): string[] {
  const { bands, ungrouped } = sessionBands({ sessions: s.sessions, groups: s.groups, worktrees: s.worktrees[project.id] ?? [], project, mode })
  return topLevel(bands, ungrouped, project.groupOrder, mode === 'none').map((t) => t.id)
}

export function manualSeeds(
  s: { projects: Project[]; sessions: Session[]; groups: Group[]; worktrees: Record<string, readonly ProjectWorktree[]> },
  from: SessionSort
): [Project['id'], string[]][] {
  return s.projects.flatMap((p): [Project['id'], string[]][] => {
    const own = new Set(s.sessions.filter((x) => x.projectId === p.id).map((x) => x.id as string))
    const shown = shownTopIds(s, p, from)
    return p.groupOrder?.some((id) => own.has(id)) || !shown.some((id) => own.has(id)) ? [] : [[p.id, shown]]
  })
}
