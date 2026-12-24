// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useMemo, useRef, useState } from 'react'
import type { SessionId } from '@shared/protocol'
import { useStore } from '../../store'
import { pinnedSessions } from '../../store/pins'
import type { Reorder, RowDnd } from './SessionRow'
import { dropOrder, holdInPinned } from './reorder'
import { lineOf, lowerHalf, type Over } from './useSessionDnD'
import { trace } from '../lib/trace'

const log = trace('sidebar')

export function usePinDnD(): { rowDnd: RowDnd; dropClassOf: (id: SessionId) => Reorder['dropClass'] } {
  const [drag, setDrag] = useState<Over | null>(null)
  const held = useRef<Over | null>(null)

  const rowDnd = useMemo((): RowDnd => {
    const aim = (next: Over | null): void => {
      held.current = next
      setDrag(next)
    }
    return {
      manual: true,
      start: (s) => {
        log('dnd-start', { kind: 'pin', id: s.id })
        holdInPinned()
        aim({ id: s.id, overId: null, after: false })
      },
      over: (e, s, onKid) => {
        const lead = held.current
        if (!lead) return
        e.stopPropagation()
        if (lead.id === s.id) return
        e.preventDefault()
        const after = onKid || lowerHalf(e)
        if (lead.overId !== s.id || lead.after !== after) aim({ ...lead, overId: s.id, after })
      },
      drop: (e, s) => {
        const lead = held.current
        if (!lead || lead.id === s.id) return
        e.preventDefault()
        e.stopPropagation()
        const st = useStore.getState()
        const pins = pinnedSessions(st.sessions, st.projects, st.activeWorkspaceId)
        const ids = dropOrder(pins, lead.id as SessionId, s.id, lead.after)
        log('dnd-drop', { kind: 'pin', ids })
        st.reorderPins(ids)
        aim(null)
      },
      end: () => aim(null)
    }
  }, [])

  return { rowDnd, dropClassOf: (id) => (drag?.id === id ? ' dragging' : lineOf(drag, id)) }
}
