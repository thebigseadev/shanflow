// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { useStore } from '../../store'
import type { Group, Session } from '@shared/protocol'
import { ChevronRight, Plus } from '../icons'
import { RailMenu, type MenuPos } from './RailMenu'
import { MoveDownGlyph, MoveUpGlyph, NewSessionGlyph, RemoveGroupGlyph, RenameGlyph, TagGlyph } from './menu-glyphs'
import { RenameInput } from './RenameInput'
import type { GroupDnd } from './useSessionDnD'
import { RowMore, rowKeys } from './row-keys'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'

const log = trace('sidebar')

export function HeaderAdd({ onAdd }: { onAdd: () => void }) {
  const t = useT()
  return (
    <button
      type="button"
      className="grp-add"
      tabIndex={-1}
      aria-label={t('chrome.palette.newSession')}
      data-tip={t('chrome.palette.newSession')}
      onClick={(e) => {
        e.stopPropagation()
        onAdd()
      }}
    >
      <Plus />
    </button>
  )
}

export function NewSessionItem({ onNew, onClose }: { onNew: () => void; onClose: () => void }) {
  const t = useT()
  return (
    <button onClick={() => { onClose(); onNew() }}>
      <NewSessionGlyph />
      {t('chrome.palette.newSession')}
    </button>
  )
}

export function MoveItems<Id extends string>({ id, order, blocked, onClose, onMove }: {
  id: Id
  order: readonly Id[]
  blocked?: string | undefined
  onClose: () => void
  onMove: (order: Id[]) => void
}) {
  const t = useT()
  const at = order.indexOf(id)
  const move = (dir: -1 | 1): void => {
    onClose()
    log('rail-menu', { action: dir < 0 ? 'moveUp' : 'moveDown', id })
    const next = [...order]
    next[at] = next[at + dir]!
    next[at + dir] = id
    onMove(next)
  }
  return (
    <>
      <button disabled={!!blocked || at <= 0} data-tip={blocked} onClick={() => move(-1)}>
        <MoveUpGlyph />
        {t('chrome.group.moveUp')}
      </button>
      <button disabled={!!blocked || at === order.length - 1} data-tip={blocked} onClick={() => move(1)}>
        <MoveDownGlyph />
        {t('chrome.group.moveDown')}
      </button>
    </>
  )
}

function GroupMenu({ group, order, pos, onClose, onRename, onNew }: {
  group: Group
  order: readonly string[]
  pos: MenuPos
  onClose: () => void
  onRename: () => void
  onNew: () => void
}) {
  const removeGroup = useStore((s) => s.removeGroup)
  const arrangeTop = useStore((s) => s.arrangeTop)
  const t = useT()
  return (
    <RailMenu pos={pos} onClose={onClose} className="ctx-menu">
      <NewSessionItem onNew={onNew} onClose={onClose} />
      <div className="rail-div" />
      <button onClick={() => { onClose(); onRename() }}>
        <RenameGlyph />
        {t('common.rename')}
      </button>
      <div className="rail-div" />
      <MoveItems id={group.id as string} order={order} onClose={onClose} onMove={(next) => arrangeTop(group.projectId, next)} />
      <div className="rail-div" />
      <button
        data-tip={t('chrome.group.removeTip')}
        onClick={() => { onClose(); log('rail-menu', { action: 'removeGroup', groupId: group.id }); void removeGroup(group.id) }}
      >
        <RemoveGroupGlyph />
        {t('chrome.group.remove')}
      </button>
    </RailMenu>
  )
}

export function GroupRow({
  group,
  order,
  sessions,
  renderSession,
  editing,
  onEditDone,
  dnd
}: {
  group: Group
  order: readonly string[]
  sessions: Session[]
  renderSession: (s: Session, level: number) => React.ReactNode
  editing: boolean
  onEditDone: () => void
  dnd: GroupDnd
}) {
  const renameGroup = useStore((s) => s.renameGroup)
  const [editName, setEditName] = useState(false)
  const collapsed = useStore((s) => !s.sidebarFilter?.trim() && !!s.groupCollapsed[group.id])
  const toggleCollapsed = useStore((s) => s.toggleGroupCollapsed)
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const openNewIn = useStore((s) => s.openNewIn)
  const renaming = editing || editName
  const newHere = (): void => {
    log('new-session', { groupId: group.id })
    openNewIn({ projectId: group.projectId, kind: 'group', groupId: group.id })
  }

  return (
    <div className={`group${dnd.bandClass}`} role="none" onDragOver={dnd.onBandDragOver} onDrop={dnd.onBandDrop}>
      <div
        className={`group-h${collapsed ? '' : ' open'}${dnd.assignOver ? ' drag-over' : ''}${dnd.reorderClass}`}
        draggable={!renaming}
        role="treeitem"
        aria-labelledby={`grow-${group.id}`}
        aria-level={2}
        aria-expanded={!collapsed}
        tabIndex={-1}
        onKeyDown={rowKeys({ rename: () => setEditName(true), menu: setMenu })}
        onClick={() => { if (!renaming) toggleCollapsed(group.id) }}
        onDragStart={dnd.onDragStart}
        onDragEnd={dnd.onDragEnd}
        onDragOver={dnd.onDragOver}
        onDragLeave={dnd.onDragLeave}
        onDrop={dnd.onDrop}
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!renaming) setMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        <TagGlyph className="gicon" />
        {renaming ? (
          <RenameInput
            value={group.name}
            onCommit={(v) => {
              setEditName(false)
              onEditDone()
              log('rename-commit', { kind: 'group', groupId: group.id })
              renameGroup(group.id, v)
            }}
            onCancel={() => {
              setEditName(false)
              onEditDone()
            }}
          />
        ) : (
          <>
            <span
              id={`grow-${group.id}`}
              className="gname"
              data-tip={group.name}
              onDoubleClick={(e) => { e.stopPropagation(); setEditName(true) }}
            >
              {group.name}
            </span>
            <HeaderAdd onAdd={newHere} />
            <RowMore onOpen={setMenu} />
            {menu && (
              <GroupMenu
                group={group}
                order={order}
                pos={menu}
                onClose={() => setMenu(null)}
                onRename={() => setEditName(true)}
                onNew={newHere}
              />
            )}
          </>
        )}
        <ChevronRight className="gchev" aria-hidden="true" />
      </div>
      {!collapsed && (
        <div className="group-sessions" role="group">{sessions.map((s) => renderSession(s, 3))}</div>
      )}
    </div>
  )
}
