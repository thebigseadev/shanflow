// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import type { ProjectWorktree, Session, WorktreeFacts } from '@shared/protocol'
import { useStore } from '../../store'
import { ChevronRight, IsoMark } from '../icons'
import { RemoveWorktreeSheet, worktreeSessions } from '../worktree/RemoveWorktreeSheet'
import { RailMenu, type MenuPos } from './RailMenu'
import { HeaderAdd, MoveItems, NewSessionItem } from './GroupRow'
import { FolderItems } from './ProjectMenu'
import { DeleteGlyph } from './menu-glyphs'
import type { GroupDnd } from './useSessionDnD'
import { RowMore, rowKeys } from './row-keys'
import { trace } from '../lib/trace'
import { branchNamesWorktree } from '@shared/worktree-names'
import { holdsWork } from '@shared/worktree-work'
import { useT } from '../../i18n'

const log = trace('sidebar')

function WorktreeMenu({ worktree, order, pos, onClose, onNew, onRemove }: {
  worktree: ProjectWorktree
  order: readonly string[]
  pos: MenuPos
  onClose: () => void
  onNew: () => void
  onRemove: () => void
}) {
  const arrangeTop = useStore((s) => s.arrangeTop)
  const t = useT()
  return (
    <RailMenu pos={pos} onClose={onClose} className="ctx-menu">
      <NewSessionItem onNew={onNew} onClose={onClose} />
      <div className="rail-div" />
      <FolderItems path={worktree.path} onClose={onClose} />
      <div className="rail-div" />
      <MoveItems id={worktree.path} order={order} onClose={onClose} onMove={(next) => arrangeTop(worktree.projectId, next)} />
      <div className="rail-div" />
      <button className="danger" onClick={() => { onClose(); onRemove() }}>
        <DeleteGlyph />
        {t('chrome.worktree.removeEllipsis')}
      </button>
    </RailMenu>
  )
}

const NOTHING_LOST: WorktreeFacts = { uncommittedFiles: 0, untrackedFiles: 0, branchOnlyCommits: 0, files: 0, additions: 0, deletions: 0 }

function useRemove(worktree: ProjectWorktree): {
  ask: WorktreeFacts | null
  remove: () => void
  done: () => void
} {
  const removeWorktree = useStore((s) => s.removeWorktree)
  const flashHint = useStore((s) => s.flashHint)
  const [ask, setAsk] = useState<WorktreeFacts | null>(null)
  const fail = (e: unknown): void => flashHint(e instanceof Error ? e.message : String(e), 6000)
  async function remove(): Promise<void> {
    if (worktree.outside) return setAsk(NOTHING_LOST)
    const facts = await window.api.getWorktreeFacts(worktree.projectId, worktree.path).catch(fail)
    if (!facts) return
    if (worktreeSessions(useStore.getState(), worktree).sessions > 0 || holdsWork(facts)) return setAsk(facts)
    log('worktree-remove', { sessions: 0, elsewhere: 0, running: 0 })
    await removeWorktree(worktree.projectId, worktree.path).catch(fail)
  }
  return { ask, remove: () => void remove(), done: () => setAsk(null) }
}

export function WorktreeRow({
  worktree,
  order,
  sessions,
  renderSession,
  dnd
}: {
  worktree: ProjectWorktree
  order: readonly string[]
  sessions: Session[]
  renderSession: (s: Session, level: number) => React.ReactNode
  dnd: GroupDnd
}) {
  const collapsed = useStore((s) => !s.sidebarFilter?.trim() && !!s.groupCollapsed[worktree.path])
  const toggleCollapsed = useStore((s) => s.toggleGroupCollapsed)
  const openNewIn = useStore((s) => s.openNewIn)
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const removal = useRemove(worktree)
  const own = branchNamesWorktree(worktree.branch, worktree.name)
  const t = useT()
  const newHere = (): void => {
    log('new-session', { worktree: true })
    openNewIn({ projectId: worktree.projectId, kind: 'worktree', path: worktree.path })
  }
  const id = `wrow-${worktree.projectId}-${worktree.name}`

  return (
    <div className={`group${dnd.bandClass}`} role="none" onDragOver={dnd.onBandDragOver} onDrop={dnd.onBandDrop}>
      <div
        className={`group-h wt-head${collapsed ? '' : ' open'}${dnd.reorderClass}`}
        draggable
        role="treeitem"
        aria-labelledby={id}
        aria-level={2}
        aria-expanded={!collapsed}
        tabIndex={-1}
        data-tip={t('chrome.worktree.branchTip', { branch: worktree.branch })}
        onKeyDown={rowKeys({ menu: setMenu })}
        onClick={() => toggleCollapsed(worktree.path)}
        onDragStart={dnd.onDragStart}
        onDragEnd={dnd.onDragEnd}
        onDragOver={dnd.onDragOver}
        onDragLeave={dnd.onDragLeave}
        onDrop={dnd.onDrop}
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        <IsoMark className="gicon" />
        <span id={id} className="gname">
          {worktree.name}
        </span>
        {!own && <span className="wt-br">{worktree.branch}</span>}
        <HeaderAdd onAdd={newHere} />
        <RowMore onOpen={setMenu} />
        {menu && (
          <WorktreeMenu
            worktree={worktree}
            order={order}
            pos={menu}
            onClose={() => setMenu(null)}
            onNew={newHere}
            onRemove={removal.remove}
          />
        )}
        <ChevronRight className="gchev" aria-hidden="true" />
      </div>
      {!collapsed && (
        <div className="group-sessions" role="group">{sessions.map((s) => renderSession(s, 3))}</div>
      )}
      {removal.ask && <RemoveWorktreeSheet worktree={worktree} facts={removal.ask} onClose={removal.done} />}
    </div>
  )
}
