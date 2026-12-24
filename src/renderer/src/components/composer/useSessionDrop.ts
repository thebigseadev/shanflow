// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState, type DragEvent } from 'react'
import type { SessionId } from '@shared/protocol'
import { draggedSession, payloadFor } from '../sidebar/reorder'
import { draggedRows, endSelection } from '../sidebar/row-select'
import { trace } from '../lib/trace'
import type { ComposerVM } from './useComposer'

const log = trace('mention')

interface SessionDrop {
  over: boolean
  onDragOver: (e: DragEvent<HTMLDivElement>) => void
  onDragLeave: (e: DragEvent<HTMLDivElement>) => void
  onDrop: (e: DragEvent<HTMLDivElement>) => void
}

export function useSessionDrop({ rich, picker, attach }: Pick<ComposerVM, 'rich' | 'picker' | 'attach'>): SessionDrop {
  const [over, setOver] = useState(false)
  const mentionable = (id: SessionId): { id: string; name: string }[] => {
    const offered = new Map(picker.matchSessions('').map((s) => [s.id, s]))
    return draggedRows(id).flatMap((row) => {
      const s = offered.get(row)
      return s && !s.disabled ? [{ id: s.id, name: s.title }] : []
    })
  }
  return {
    over,
    onDragOver: (e) => {
      const id = draggedSession(e)
      if (id && !mentionable(id).length) return
      e.preventDefault()
      setOver(!!id || e.dataTransfer.types.includes('Files'))
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
    },
    onDrop: (e) => {
      setOver(false)
      const dragged = payloadFor(e)
      if (!dragged) return void attach.dropFiles(e)
      const chips = mentionable(dragged.id)
      if (!chips.length) return
      e.preventDefault()
      log('commit', { kind: 'session', pick: 'drop', ids: chips.map((c) => c.id) })
      rich.current?.dropChips(chips)
      if (draggedRows(dragged.id).length > 1) endSelection()
    }
  }
}
