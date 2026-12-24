// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProjectId, Session, SessionId } from '@shared/protocol'
import { useStore } from '../../store'
import type { RowSel } from '../../store/slices/row-select'
import { isCmdOrCtrl } from '../lib/keyboard'
import { trace } from '../lib/trace'

const log = trace('sidebar')

const alone = (row: Element): boolean => row.matches('.kid, .pins *')

function pickable(projectId: string): SessionId[] {
  const rows = document.querySelectorAll<HTMLElement>(`[role="tree"] .s-item[data-project="${projectId}"]`)
  return [...rows].filter((r) => !alone(r)).map((r) => r.dataset.session as SessionId)
}

function run(projectId: string, anchor: SessionId, to: SessionId): SessionId[] {
  const rows = pickable(projectId)
  const a = rows.indexOf(anchor)
  const b = rows.indexOf(to)
  if (b < 0) return []
  if (a < 0) return [to]
  return rows.slice(Math.min(a, b), Math.max(a, b) + 1)
}

function seed(projectId: Session['projectId']): RowSel | null {
  const open = useStore.getState().activeId as SessionId | null
  return open && pickable(projectId).includes(open) ? { projectId, ids: [open], anchor: open } : null
}

const set = (sel: RowSel | null): void => {
  log('row-select', { ids: sel?.ids.length ?? 0 })
  useStore.getState().setRowSel(sel)
}

function extend(projectId: Session['projectId'], from: RowSel | null, to: SessionId): void {
  const anchor = from?.anchor ?? to
  const ids = run(projectId, anchor, to)
  set(ids.length > 1 ? { projectId, ids, anchor } : null)
}

function toggle(projectId: Session['projectId'], from: RowSel | null, id: SessionId): void {
  const ids = from?.ids ?? []
  if (!ids.includes(id)) return set({ projectId, ids: [...ids, id], anchor: id })
  const left = ids.filter((x) => x !== id)
  set(left.length > 1 ? { projectId, ids: left, anchor: id } : null)
}

export function selectClick(e: React.MouseEvent, session: Session): boolean {
  const add = isCmdOrCtrl(e)
  if ((!add && !e.shiftKey) || alone(e.currentTarget)) return false
  const cur = useStore.getState().rowSel
  if (cur && cur.projectId !== session.projectId) return false
  const from = cur ?? seed(session.projectId)
  if (add) toggle(session.projectId, from, session.id)
  else extend(session.projectId, from, session.id)
  return true
}

export function selectByKey(row: HTMLElement, to: HTMLElement | undefined): boolean {
  const projectId = row.dataset.project as ProjectId | undefined
  if (!projectId || !to || to.dataset.project !== projectId || alone(row) || alone(to)) return false
  const cur = useStore.getState().rowSel
  const from = cur?.projectId === projectId ? cur : { projectId, ids: [], anchor: row.dataset.session as SessionId }
  extend(projectId, from, to.dataset.session as SessionId)
  return true
}

export function draggedRows(id: SessionId): SessionId[] {
  const sel = useStore.getState().rowSel
  if (!sel?.ids.includes(id)) return [id]
  const order = pickable(sel.projectId)
  return [...sel.ids].sort((a, b) => order.indexOf(a) - order.indexOf(b))
}

export function endSelection(): void {
  if (useStore.getState().rowSel) set(null)
}
