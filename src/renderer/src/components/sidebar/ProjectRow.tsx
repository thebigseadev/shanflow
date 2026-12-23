// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import {
  useStore,
  sessionsForProject,
  sessionBands,
  freeBandName,
  inListedWorktree,
  topLevel
} from '../../store'
import type { Project, Session } from '@shared/protocol'
import { enginesMixed } from '@shared/codex'
import { lastKnownAuth } from '../../store/engine-ready'
import { nestedIds } from '../../store/nesting'
import { Plus, Folder, FolderOpen, Viewfinder } from '../icons'
import type { MenuPos } from './RailMenu'
import { ProjectMenu } from './ProjectMenu'
import { ProjectReading } from './ProjectReading'
import { useProjectRequests } from '../requests/useProjectRequests'
import { LinkProjectsSheet, ProjectLinkChain } from './ProjectLinks'
import { RenameInput } from './RenameInput'
import { SessionFamily } from './SessionFamily'
import { GroupRow } from './GroupRow'
import { WorktreeRow } from './WorktreeRow'
import { WorktreeMakingRow } from './WorktreeMakingRow'
import { MAIN_CHECKOUT } from './reorder'
import { useSessionDnD } from './useSessionDnD'
import { useRemoveProject } from './RemoveProjectSheet'
import { shownWorktrees, useOwnSessions } from './useOwnSessions'
import { needsYouCount } from './project-counts'
import { RowMore, rowKeys } from './row-keys'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'
import { TEST_IDS } from '../../testids'

const log = trace('sidebar')

const NO_KIDS: readonly Session[] = []

function kidsByParent(sessions: readonly Session[]): Map<string, Session[]> {
  const out = new Map<string, Session[]>()
  for (const s of sessions) if (s.parentId) out.set(s.parentId, [...(out.get(s.parentId) ?? []), s])
  for (const list of out.values()) list.sort((a, b) => a.createdAt - b.createdAt)
  return out
}
const NO_WORKTREES: readonly never[] = []

export function ProjectRow({ project, filter = '' }: { project: Project; filter?: string }) {
  const sessions = useOwnSessions()
  const removal = useRemoveProject(project)
  const groups = useStore((s) => s.groups)
  const expanded = useStore((s) => s.expanded)
  const toggleProject = useStore((s) => s.toggleProject)
  const selectProject = useStore((s) => s.selectProject)
  const renameProject = useStore((s) => s.renameProject)
  const openNew = useStore((s) => s.openNew)
  const focused = useStore((s) => s.projectFocus[s.activeWorkspaceId] === project.id)
  const focusProject = useStore((s) => s.focusProject)
  const createGroup = useStore((s) => s.createGroup)
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const [linkSheet, setLinkSheet] = useState(false)
  const requests = useProjectRequests(project.id)
  const editGroupId = useStore((s) => s.namingGroupId)
  const setEditGroupId = useStore((s) => s.setNamingGroup)
  const allWorktrees = useStore((s) => s.worktrees[project.id] ?? NO_WORKTREES)
  const showOutside = useStore((s) => s.showOutsideWorktrees)
  const worktrees = shownWorktrees(allWorktrees, showOutside)
  const making = useStore((s) => (s.wtMaking?.projectId === project.id ? s.wtMaking : null))
  const listed = useStore((s) => s.worktrees)

  const sessionSort = useStore((s) => s.sessionSort)
  const scanning = useStore((s) => !!s.scanning[project.id])
  const q = filter.trim().toLowerCase()
  const open = !!q || !!expanded[project.id] || scanning
  const manual = sessionSort === 'none'
  const projSessions = sessionsForProject(sessions, project.id, sessionSort, project.sessionOrder)
  const nested = nestedIds(projSessions)
  const { bands: bandsAll, ungrouped: ungroupedAll } = sessionBands({
    sessions: q ? sessions : sessions.filter((s) => !nested.has(s.id)),
    groups,
    worktrees,
    project,
    mode: sessionSort
  })
  const match = (s: Session) => s.title.toLowerCase().includes(q)
  const ungrouped = q ? ungroupedAll.filter(match) : ungroupedAll
  const bands = q
    ? bandsAll.map((b) => ({ ...b, sessions: b.sessions.filter(match) })).filter((b) => b.sessions.length > 0)
    : bandsAll
  const top = topLevel(bands, ungrouped, project.groupOrder, manual)
  const topIds = manual ? topLevel(bandsAll, ungroupedAll, project.groupOrder, true).map((t) => t.id) : bandsAll.map((b) => b.id)
  const needsYou = useStore((s) => needsYouCount(s, project.id))
  const mixed = useStore((s) => enginesMixed(lastKnownAuth(s)))
  const activeId = useStore((s) => s.activeId)
  const nestFolded = useStore((s) => s.nestFolded)
  const t = useT()

  const placeOf = (s: Session): string => (inListedWorktree({ worktrees: listed }, s) ? s.worktree!.path : MAIN_CHECKOUT)
  const { ungroupOver, rowDnd, dropClassOf, ungroupZoneDnd, groupDndFor } =
    useSessionDnD({ projectId: project.id, manual, projSessions, topIds, placeOf })

  async function newGroup() {
    const name = freeBandName(useStore.getState(), project.id, (n) => (n === 1 ? t('chrome.group.new') : t('chrome.group.newN', { n })))
    const reason = await createGroup(project.id, name)
    if (reason) return
    log('new-group', { projectId: project.id })
    if (!open) toggleProject(project.id)
    const created = useStore
      .getState()
      .groups.find((g) => g.projectId === project.id && g.name === name)
    if (created) setEditGroupId(created.id)
  }

  const kids = q ? undefined : kidsByParent(projSessions)
  const renderSession = (s: Session, level: number) => {
    const family = kids?.get(s.id) ?? NO_KIDS
    const openHere = activeId === s.id || family.some((k) => k.id === activeId) ? activeId : null
    return (
      <SessionFamily
        key={s.id}
        session={s}
        kids={family}
        dnd={rowDnd}
        dropClass={dropClassOf(s.id)}
        level={level}
        mixed={mixed}
        activeId={openHere}
        folded={!!nestFolded[s.id]}
      />
    )
  }

  return (
    <div className={`proj${open ? ' open' : ''}${scanning ? ' loading' : ''}`} data-proj={project.id} data-testid={TEST_IDS.projectRow} role="none">
      <div
        className="proj-h"
        role="treeitem"
        aria-labelledby={`prow-${project.id}`}
        aria-level={1}
        aria-expanded={open}
        tabIndex={-1}
        onKeyDown={rowKeys({ rename: () => setEditing(true), menu: setMenu })}
        onClick={() => {
          if (editing) return
          log('project-select', { projectId: project.id })
          toggleProject(project.id)
          selectProject(project.id)
        }}
        onPointerEnter={requests.readHome}
        onContextMenu={(e) => {
          e.preventDefault()
          if (!editing) setMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        {open ? <FolderOpen className="pfolder" /> : <Folder className="pfolder" />}
        {editing ? (
          <RenameInput
            value={project.name}
            onCommit={(v) => { setEditing(false); log('rename-commit', { kind: 'project', projectId: project.id }); renameProject(project.id, v) }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <span id={`prow-${project.id}`} className="pname">{project.name}</span>
            {scanning ? (
              <span className="pspin" />
            ) : (
              needsYou > 0 && (
                <span className="proj-badge" data-tip={t('chrome.workspace.waitingTip')}>
                  <span className="attn-dot" />
                  <span className="pc-num">{needsYou}</span>
                </span>
              )
            )}
            <div className="proj-actions">
              <ProjectLinkChain project={project} onManage={() => setLinkSheet(true)} />
              {requests.button}
              {}
              <button
                className="proj-action-btn proj-focus"
                tabIndex={-1}
                aria-pressed={focused}
                data-tip={t(focused ? 'chrome.project.showAll' : 'chrome.project.focus')}
                aria-label={t(focused ? 'chrome.project.showAll' : 'chrome.project.focus')}
                onClick={(e) => {
                  e.stopPropagation()
                  focusProject(focused ? null : project.id)
                }}
              >
                <Viewfinder />
              </button>
              <RowMore className="proj-action-btn" onOpen={setMenu} />
              <button
                className="proj-action-btn"
                tabIndex={-1}
                data-tip={t('chrome.palette.newSession')}
                aria-label={t('chrome.palette.newSession')}
                onClick={(e) => {
                  e.stopPropagation()
                  log('new-session', { projectId: project.id })
                  selectProject(project.id)
                  openNew()
                }}
              >
                <Plus />
              </button>
            </div>
            {linkSheet && <LinkProjectsSheet project={project} onClose={() => setLinkSheet(false)} />}
            {removal.sheet}
            {requests.popover}
            {menu && (
              <ProjectMenu
                project={project}
                pos={menu}
                onClose={() => setMenu(null)}
                onRename={() => setEditing(true)}
                onNewGroup={() => void newGroup()}
                onRequests={() => requests.openAt(menu)}
                onLink={() => setLinkSheet(true)}
                onRemove={removal.remove}
              />
            )}
          </>
        )}
      </div>
      <div
        className={`proj-sessions${ungroupOver ? ' drag-over' : ''}`}
        role="group"
        onDragOver={ungroupZoneDnd.onDragOver}
        onDragLeave={ungroupZoneDnd.onDragLeave}
        onDrop={ungroupZoneDnd.onDrop}
      >
        {scanning ? (
          <ProjectReading />
        ) : open ? (
          <>
            {making && <WorktreeMakingRow name={making.name} branch={making.branch} />}
            {top.map((b) =>
              b.kind === 'session' ? (
                renderSession(b.session, 2)
              ) : b.kind === 'group' ? (
                <GroupRow
                  key={b.id}
                  group={b.group}
                  order={topIds}
                  sessions={b.sessions}
                  renderSession={renderSession}
                  editing={editGroupId === b.id}
                  onEditDone={() => setEditGroupId(null)}
                  dnd={groupDndFor(b.id)}
                />
              ) : (
                <WorktreeRow
                  key={b.id}
                  worktree={b.worktree}
                  order={topIds}
                  sessions={b.sessions}
                  renderSession={renderSession}
                  dnd={groupDndFor(b.id, false)}
                />
              )
            )}
            {!q && projSessions.length === 0 && bandsAll.length === 0 && !making && (
              <div
                className="s-item"
                role="treeitem"
                aria-level={2}
                tabIndex={-1}
                onClick={() => {
                  selectProject(project.id)
                  openNew()
                }}
              >
                <span className="s-title" style={{ color: 'var(--text-3)' }}>
                  {t('chrome.project.startSession')}
                </span>
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  )
}
