// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import { flushSync } from 'react-dom'
import { useStore, projectsForWorkspace } from '../../store'
import { arrangedProjects } from '../../store/session-sort'
import type { Project, ProjectId, WorkspaceId } from '@shared/protocol'
import { Gear } from '../icons'
import { copyText } from '../lib/clipboard'
import { WsTile } from '../titlebar/ws-tile'
import { RailMenu, RailSubMenu, type MenuPos } from './RailMenu'
import { ChainIcon } from './ProjectLinks'
import { MoveItems } from './GroupRow'
import { headTop, holdAt, projectHead } from './project-hold'
import {
  CopyGlyph, FolderGlyph, MoveToWorkspaceGlyph, PlusGlyph, RemoveProjectGlyph, RenameGlyph, TerminalGlyph
} from './menu-glyphs'
import { NewHereItems } from './NewHereItems'
import { RequestGlyph } from '../requests/glyphs'
import { prHost } from '../review/reviewLogic'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'

const log = trace('sidebar')

function MoveToWorkspace({ project, onClose }: { project: Project; onClose: () => void }) {
  const workspaces = useStore((s) => s.workspaces)
  const moveProjectToWorkspace = useStore((s) => s.moveProjectToWorkspace)
  const createWorkspace = useStore((s) => s.createWorkspace)
  const t = useT()

  const to = (id: WorkspaceId): void => {
    onClose()
    if (id === project.workspaceId) return
    log('rail-menu', { action: 'moveToWorkspace', projectId: project.id, workspaceId: id })
    void moveProjectToWorkspace(project.id, id)
  }
  async function toNew(): Promise<void> {
    onClose()
    log('rail-menu', { action: 'moveToNewWorkspace', projectId: project.id })
    await createWorkspace(t('chrome.workspace.newName'))
    await moveProjectToWorkspace(project.id, useStore.getState().activeWorkspaceId)
  }
  if (workspaces.length < 2)
    return (
      <button onClick={() => void toNew()}>
        <MoveToWorkspaceGlyph />
        {t('chrome.project.moveToNewWorkspace')}
      </button>
    )

  return (
    <RailSubMenu className="ws-move" icon={<MoveToWorkspaceGlyph />} label={t('chrome.project.moveToWorkspace')}>
      {workspaces.map((w) => {
        const here = w.id === project.workspaceId
        return (
          <button key={w.id} role="menuitemradio" aria-checked={here} className={here ? 'ws-pick cur' : 'ws-pick'} onClick={() => to(w.id)}>
            <WsTile ws={w} />
            {w.name}
          </button>
        )
      })}
      <div className="rail-div" />
      <button className="mk-new" onClick={() => void toNew()}>
        <PlusGlyph />
        {t('chrome.workspace.new')}
      </button>
    </RailSubMenu>
  )
}

function MoveProject({ project, onClose }: { project: Project; onClose: () => void }) {
  const projects = useStore((s) => s.projects)
  const order = useStore((s) => s.workspaces.find((w) => w.id === project.workspaceId)?.projectOrder)
  const filtering = useStore((s) => !!s.sidebarFilter?.trim())
  const arrangeProjects = useStore((s) => s.arrangeProjects)
  const t = useT()
  const ids = arrangedProjects(projectsForWorkspace(projects, project.workspaceId), order).map((p) => p.id)
  if (ids.length < 2) return null
  const move = (next: ProjectId[]): void => {
    const y = headTop(project.id)
    flushSync(() => arrangeProjects(next))
    holdAt(project.id, y)
    projectHead(project.id).focus({ preventScroll: true })
  }
  return <MoveItems id={project.id} order={ids} blocked={filtering ? t('chrome.project.clearFilter') : undefined} onClose={onClose} onMove={move} />
}

export function FolderItems({ path, onClose }: { path: string; onClose: () => void }) {
  const t = useT()
  const act = (action: string, run: () => void) => (): void => {
    onClose()
    log('rail-menu', { action })
    run()
  }
  return (
    <>
      <button onClick={act('showInFinder', () => void window.api.showInFinder(path))}>
        <FolderGlyph />
        {window.api.platform === 'win32' ? t('chrome.folder.showInExplorer') : t('chrome.folder.showInFinder')}
      </button>
      {}
      <button onClick={act('showInTerminal', () => void window.api.showInTerminal(path))}>
        <TerminalGlyph />
        {t('chrome.folder.openInTerminal')}
      </button>
      <button onClick={act('copyPath', () => void copyText(path))}>
        <CopyGlyph />
        {t('chrome.folder.copyPath')}
      </button>
    </>
  )
}

export function ProjectMenu({ project, pos, onClose, onRename, onNewGroup, onRequests, onLink, onRemove }: {
  project: Project
  pos: MenuPos
  onClose: () => void
  onRename: () => void
  onNewGroup: () => void
  onRequests: () => void
  onLink: () => void
  onRemove: () => void
}) {
  const selectProject = useStore((s) => s.selectProject)
  const openSettings = useStore((s) => s.openSettings)
  const linkable = useStore((s) => s.projects.some((p) => p.id !== project.id && p.workspaceId === project.workspaceId))
  const home = useStore((s) => s.requestsHomes[project.id])
  const loadHome = useStore((s) => s.loadRequestsHome)
  useEffect(() => void loadHome(project.id), [project.id, loadHome])
  const t = useT()
  const act = (action: string, run: () => void) => (): void => {
    onClose()
    log('rail-menu', { action, projectId: project.id })
    run()
  }

  return (
    <RailMenu pos={pos} onClose={onClose} className="ctx-menu">
      <NewHereItems project={project} onClose={onClose} onNewGroup={onNewGroup} />
      <div className="rail-div" />
      <button onClick={act('rename', onRename)}>
        <RenameGlyph />
        {t('common.rename')}
      </button>
      <button onClick={act('projectSettings', () => { selectProject(project.id); openSettings('project') })}>
        <Gear sw={2} />
        {t('chrome.project.settings')}
      </button>
      {home && (
        <button onClick={act('requests', onRequests)}>
          <RequestGlyph />
          {t('chrome.requests.menu', prHost(home.host === 'gitlab'))}
        </button>
      )}
      <div className="rail-div" />
      <FolderItems path={project.path} onClose={onClose} />
      <div className="rail-div" />
      <MoveProject project={project} onClose={onClose} />
      <MoveToWorkspace project={project} onClose={onClose} />
      <button
        disabled={!linkable}
        data-tip={linkable ? undefined : t('chrome.project.noOther')}
        onClick={act('linkProjects', onLink)}
      >
        <ChainIcon />
        {t('chrome.project.link')}
      </button>
      <button data-tip={t('chrome.project.folderStays')} onClick={act('removeProject', onRemove)}>
        <RemoveProjectGlyph />
        {t('chrome.project.remove')}
      </button>
    </RailMenu>
  )
}
