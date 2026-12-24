// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { asGroupId, type GroupId, type ProjectId, type Session, type SessionId } from '@shared/protocol'
import { useStore } from '../../store'
import type { Reorder, RowDnd } from './SessionRow'
import {
  SESSION_MIME,
  GROUP_MIME,
  dropOrder,
  dropGroupOrder,
  payloadFor,
  groupPayloadFor,
  ownSessionDrag,
  endSessionDrag,
  MAIN_CHECKOUT
} from './reorder'
import { selectedRows } from '../../store/slices/row-select'
import { trace } from '../lib/trace'

const log = trace('sidebar')

type HeaderDnd = {
  onDragOver: (e: React.DragEvent) => void
  onDragLeave: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
}

type Line = '' | ' drop-before' | ' drop-after'

export type GroupDnd = HeaderDnd & {
  assignOver: boolean
  reorderClass: '' | ' dragging'
  bandClass: Line
  onDragStart: (e: React.DragEvent) => void
  onDragEnd: () => void
  onBandDragOver: (e: React.DragEvent) => void
  onBandDrop: (e: React.DragEvent) => void
}

export type Over = { id: string; overId: string | null; after: boolean }

export const lineOf = (o: Over | null, id: string): Line => (o?.overId === id ? (o.after ? ' drop-after' : ' drop-before') : '')

export const lowerHalf = (e: React.DragEvent): boolean => {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  return e.clientY - rect.top > rect.height / 2
}

const headerTop = (e: React.DragEvent): boolean => {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  return e.clientY - rect.top < rect.height * 0.3
}

export function useSessionDnD({
  projectId,
  manual,
  projSessions,
  topIds,
  placeOf
}: {
  projectId: ProjectId
  manual: boolean
  projSessions: Session[]
  topIds: string[]
  placeOf: (s: Session) => string
}): {
  groupOver: string | null
  ungroupOver: boolean
  rowDnd: RowDnd
  dropClassOf: (id: SessionId) => Reorder['dropClass']
  ungroupZoneDnd: HeaderDnd
  groupDndFor: (id: string, takesSessions?: boolean) => GroupDnd
} {
  const sessions = useStore((s) => s.sessions)
  const reorderSessions = useStore((s) => s.reorderSessions)
  const arrangeTop = useStore((s) => s.arrangeTop)
  const assignSessionToGroup = useStore((s) => s.assignSessionToGroup)

  const [groupOver, setGroupOver] = useState<string | null>(null)
  const [ungroupOver, setUngroupOver] = useState(false)
  const [drag, setDrag] = useState<Over | null>(null)
  const [gdrag, setGdrag] = useState<Over | null>(null)
  const endDrags = (): void => {
    setDrag(null)
    setGdrag(null)
  }
  const aim = (lead: Over, isBand: boolean, overId: string, after: boolean): void => {
    if (lead.overId !== overId || lead.after !== after) (isBand ? setGdrag : setDrag)({ ...lead, overId, after })
  }

  useEffect(() => {
    const clear = (): void => {
      setGroupOver(null)
      setUngroupOver(false)
      endSessionDrag()
    }
    const end = (): void => {
      clear()
      endDrags()
    }
    window.addEventListener('drop', clear, true)
    window.addEventListener('dragend', end, true)
    return () => {
      window.removeEventListener('drop', clear, true)
      window.removeEventListener('dragend', end, true)
    }
  }, [])

  const live = useRef({ drag, gdrag, sessions, projSessions, placeOf, topIds })
  useLayoutEffect(() => {
    live.current = { drag, gdrag, sessions, projSessions, placeOf, topIds }
  })
  const draggedOf = (id: string): Session | undefined => live.current.sessions.find((x) => x.id === id)
  const samePlace = (dragId: string, s: Session): boolean => {
    const dragged = draggedOf(dragId)
    return !!dragged && live.current.placeOf(dragged) === live.current.placeOf(s)
  }
  const movingOf = (id: string): Session[] => {
    const sel = selectedRows(useStore.getState())
    const ids = sel.length > 1 && sel.some((x) => x.id === id) ? sel.map((x) => x.id) : [id]
    const order = live.current.projSessions.map((x) => x.id)
    return live.current.sessions.filter((x) => ids.includes(x.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  }
  const groupable = (id: string): Session[] => movingOf(id).filter((x) => live.current.placeOf(x) === MAIN_CHECKOUT)
  const doneWith = (moved: readonly unknown[]): void => {
    if (moved.length > 1) useStore.getState().setRowSel(null)
  }
  const regroup = (moving: readonly Session[], groupId: GroupId | null): void => {
    for (const x of moving) {
      if ((x.groupId ?? null) === groupId) continue
      log('dnd-assign', { sessionId: x.id, groupId })
      assignSessionToGroup(x.id, groupId)
    }
  }
  const placeTop = (ids: string[], overId: string, after: boolean): void => {
    for (const id of ids) {
      const dragged = draggedOf(id)
      if (dragged?.groupId) assignSessionToGroup(dragged.id, null)
    }
    const order = dropGroupOrder(live.current.topIds, ids, overId, after)
    log('dnd-drop', { kind: 'top', projectId, ids: order })
    arrangeTop(projectId, order)
  }
  const isTop = (s: Session): boolean => manual && live.current.topIds.includes(s.id)

  const rowDnd = useMemo(
    (): RowDnd => ({
      manual,
      start: (s) => {
        if (!manual) return
        log('dnd-start', { kind: 'session', id: s.id })
        setDrag({ id: s.id, overId: null, after: false })
      },
      over: (e, s, onKid) => {
        const { drag, gdrag } = live.current
        const lead = gdrag ?? drag
        if (!lead || !(gdrag ? isTop(s) : samePlace(lead.id, s))) return
        e.stopPropagation()
        if (lead.id === s.id || (!gdrag && movingOf(lead.id).some((x) => x.id === s.id))) return
        e.preventDefault()
        aim(lead, !!gdrag, s.id, onKid || lowerHalf(e))
      },
      drop: (e, s) => {
        const { drag, gdrag, projSessions } = live.current
        const lead = gdrag ?? drag
        if (!lead || lead.id === s.id || !(gdrag ? isTop(s) : samePlace(lead.id, s))) return
        e.preventDefault()
        e.stopPropagation()
        const place = live.current.placeOf(s)
        const moving = gdrag ? [] : movingOf(lead.id).filter((x) => live.current.placeOf(x) === place)
        if (moving.some((x) => x.id === s.id)) return
        if (gdrag) placeTop([lead.id], s.id, lead.after)
        else if (isTop(s)) placeTop(groupable(lead.id).map((x) => x.id), s.id, lead.after)
        else {
          if (place === MAIN_CHECKOUT) regroup(moving, s.groupId ?? null)
          const order = dropOrder(projSessions, moving.map((x) => x.id), s.id, lead.after)
          log('dnd-drop', { kind: 'session', projectId, ids: order })
          reorderSessions(projectId, order)
        }
        doneWith(moving)
        endDrags()
      },
      end: () => setDrag(null)
    }),
    [manual, projectId, reorderSessions, arrangeTop]
  )

  const dropClassOf = (id: SessionId): Reorder['dropClass'] => (drag?.id === id ? ' dragging' : lineOf(drag, id) || lineOf(gdrag, id))

  const ungroupZoneDnd: HeaderDnd = {
    onDragOver: (e) => {
      if (!ownSessionDrag(e, projectId)) return
      e.preventDefault()
      if (!ungroupOver) setUngroupOver(true)
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setUngroupOver(false)
    },
    onDrop: (e) => {
      if (!e.dataTransfer.types.includes(SESSION_MIME)) return
      setUngroupOver(false)
      setDrag(null)
      const payload = payloadFor(e)
      if (!payload || payload.from !== projectId) return
      const moving = groupable(payload.id)
      for (const x of moving) {
        if (!x.groupId) continue
        log('dnd-drop', { kind: 'ungroup', sessionId: x.id })
        assignSessionToGroup(x.id, null)
      }
      doneWith(moving)
    }
  }

  const topSessionDrag = (e: React.DragEvent): boolean => manual && !!drag && ownSessionDrag(e, projectId)

  const groupDndFor = (groupId: string, takesSessions = true): GroupDnd => ({
    assignOver: groupOver === groupId,
    reorderClass: gdrag?.id === groupId ? ' dragging' : '',
    bandClass: lineOf(gdrag, groupId) || lineOf(drag, groupId),
    onDragStart: (e) => {
      e.dataTransfer.setData(GROUP_MIME, JSON.stringify({ id: groupId, from: projectId }))
      e.dataTransfer.effectAllowed = 'move'
      log('dnd-start', { kind: 'group', id: groupId })
      setGdrag({ id: groupId, overId: null, after: false })
    },
    onDragEnd: () => setGdrag(null),
    onDragOver: (e) => {
      if (e.dataTransfer.types.includes(GROUP_MIME)) return
      if (!takesSessions || (topSessionDrag(e) && headerTop(e))) {
        if (!manual) e.stopPropagation()
        if (groupOver === groupId) setGroupOver(null)
        return
      }
      if (!ownSessionDrag(e, projectId)) return
      e.preventDefault()
      e.stopPropagation()
      if (groupOver !== groupId) setGroupOver(groupId)
      if (drag?.overId) setDrag({ ...drag, overId: null })
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setGroupOver(null)
    },
    onDrop: (e) => {
      if (!e.dataTransfer.types.includes(SESSION_MIME) || !takesSessions || (manual && drag && headerTop(e))) return
      e.preventDefault()
      e.stopPropagation()
      setGroupOver(null)
      const payload = payloadFor(e)
      const moving = payload && payload.from === projectId ? groupable(payload.id) : []
      for (const x of moving) {
        if (x.groupId === groupId) continue
        log('dnd-drop', { kind: 'assignToGroup', sessionId: x.id, groupId })
        assignSessionToGroup(x.id, asGroupId(groupId))
      }
      doneWith(moving)
      setDrag(null)
    },
    onBandDragOver: (e) => {
      const isBand = e.dataTransfer.types.includes(GROUP_MIME)
      const lead = isBand ? gdrag : topSessionDrag(e) ? drag : null
      if (!lead || lead.id === groupId) return
      e.preventDefault()
      e.stopPropagation()
      aim(lead, isBand, groupId, lowerHalf(e))
    },
    onBandDrop: (e) => {
      const isBand = e.dataTransfer.types.includes(GROUP_MIME)
      const lead = isBand ? gdrag : manual && e.dataTransfer.types.includes(SESSION_MIME) ? drag : null
      if (!lead || lead.overId !== groupId) return
      e.preventDefault()
      e.stopPropagation()
      const payload = isBand ? groupPayloadFor(e) : payloadFor(e)
      const dragged = !isBand && draggedOf(lead.id)
      const fits = isBand || (dragged && placeOf(dragged) === MAIN_CHECKOUT)
      if (payload && payload.from === projectId && payload.id !== groupId && fits)
        placeTop(isBand ? [lead.id] : groupable(lead.id).map((x) => x.id), groupId, lead.after)
      endDrags()
    }
  })

  return { groupOver, ungroupOver, rowDnd, dropClassOf, ungroupZoneDnd, groupDndFor }
}
