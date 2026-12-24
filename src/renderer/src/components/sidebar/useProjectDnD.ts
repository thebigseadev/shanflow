// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { flushSync } from 'react-dom'
import type { ProjectId } from '@shared/protocol'
import { useStore } from '../../store'
import { PROJECT_MIME, dropGroupOrder } from './reorder'
import { headTop, holdAt, sideScroll } from './project-hold'
import { trace } from '../lib/trace'

const log = trace('sidebar')

type Held = { id: ProjectId; gap: number | null }

const HEADS = '.proj-h'
const gapAt = (scroll: HTMLElement, y: number): number =>
  [...scroll.querySelectorAll(`.projects ${HEADS}`)].filter((h) => {
    const r = h.getBoundingClientRect()
    return y > r.top + r.height / 2
  }).length

export function useProjectDnD(ids: readonly ProjectId[]): {
  moving: boolean
  markOf: (id: ProjectId) => string
  onDragStart: (e: React.DragEvent) => void
} {
  const [held, setHeld] = useState<Held | null>(null)

  const onDragStart = (e: React.DragEvent): void => {
    const row = e.target as HTMLElement
    if (!row.matches(HEADS)) return
    const id = row.closest<HTMLElement>('.proj')!.dataset.proj as ProjectId
    e.dataTransfer.setData(PROJECT_MIME, id)
    e.dataTransfer.effectAllowed = 'move'
    log('dnd-start', { kind: 'project', id })

    const scroll = sideScroll(id)
    const back = scroll.scrollTop
    const top = headTop(id)
    const grab = e.clientY - top
    const at = ids.indexOf(id)
    let gap: number | null = null
    let landed: { y: number; gap: number } | null = null

    const aim = (next: number | null): void => {
      if (next === gap) return
      gap = next
      setHeld({ id, gap })
    }
    const over = (ev: DragEvent): void => {
      ev.preventDefault()
      aim(gapAt(scroll, ev.clientY))
    }
    const leave = (ev: DragEvent): void => {
      if (!scroll.contains(ev.relatedTarget as Node | null)) aim(null)
    }
    const drop = (ev: DragEvent): void => {
      ev.preventDefault()
      if (gap !== null) landed = { y: ev.clientY - grab, gap }
    }
    const end = (): void => {
      clearTimeout(lift)
      scroll.removeEventListener('dragover', over)
      scroll.removeEventListener('dragleave', leave)
      scroll.removeEventListener('drop', drop)
      const to = landed?.gap ?? at
      const moved = to !== at && to !== at + 1
      flushSync(() => {
        setHeld(null)
        if (!moved) return
        const order = to < ids.length ? dropGroupOrder([...ids], id, ids[to]!, false) : dropGroupOrder([...ids], id, ids.at(-1)!, true)
        log('dnd-drop', { kind: 'project', ids: order })
        useStore.getState().arrangeProjects(order as ProjectId[])
      })
      scroll.style.scrollbarGutter = ''
      holdAt(id, landed?.y ?? top)
      if (!landed) scroll.scrollTop = back
    }
    const lift = setTimeout(() => {
      if (scroll.scrollHeight > scroll.clientHeight) scroll.style.scrollbarGutter = 'stable'
      flushSync(() => setHeld({ id, gap }))
      holdAt(id, top, true)
    }, 0)
    scroll.addEventListener('dragover', over)
    scroll.addEventListener('dragleave', leave)
    scroll.addEventListener('drop', drop)
    window.addEventListener('dragend', end, { once: true })
  }

  const markOf = (id: ProjectId): string => {
    if (!held) return ''
    const at = ids.indexOf(held.id)
    if (id === held.id) return ' held'
    if (held.gap === null || held.gap === at || held.gap === at + 1) return ''
    if (id === ids[held.gap]) return ' line-up'
    return held.gap === ids.length && id === ids.at(-1) ? ' line-down' : ''
  }

  return { moving: !!held, markOf, onDragStart }
}
