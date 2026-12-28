// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { isComposing } from '../keyboard'

type Press = Pick<KeyboardEvent, 'key' | 'keyCode' | 'defaultPrevented' | 'preventDefault' | 'stopPropagation'> & {
  isComposing?: boolean
  nativeEvent?: { isComposing?: boolean }
}

const freeEsc = (e: Press): boolean => e.key === 'Escape' && !e.defaultPrevented && !isComposing(e)

function claim(e: Press): void {
  e.preventDefault()
  e.stopPropagation()
}

let tail: ((e: KeyboardEvent) => void) | undefined
let beforeSurfaces: ((e: Pick<KeyboardEvent, 'repeat'>) => boolean) | undefined

function keepTailLast(html: HTMLElement): void {
  if (!tail) return
  html.removeEventListener('keydown', tail)
  html.addEventListener('keydown', tail)
}

export function installEscTail(run: (e: Pick<KeyboardEvent, 'repeat'>) => boolean): () => void {
  const html = document.documentElement
  const onKey = (e: KeyboardEvent): void => {
    if (freeEsc(e) && run(e)) claim(e)
  }
  tail = onKey
  beforeSurfaces = run
  html.addEventListener('keydown', onKey)
  return () => {
    html.removeEventListener('keydown', onKey)
    if (tail === onKey) tail = undefined
    if (beforeSurfaces === run) beforeSurfaces = undefined
  }
}

export const escTailTakes = (e: Pick<KeyboardEvent, 'repeat'>): boolean => !!beforeSurfaces?.(e)

let opened = 0
const openNow = new Set<number>()
const openSurface = (): number => {
  opened += 1
  openNow.add(opened)
  return opened
}
const openedAfter = (id: number): boolean => [...openNow].some((n) => n > id)

export function useEscape(active: boolean, run: (e: KeyboardEvent) => boolean | void, under = false): void {
  const latest = useRef(run)
  latest.current = run
  useEffect(() => {
    if (!active) return
    const id = openSurface()
    const onKey = (e: KeyboardEvent): void => {
      if (!freeEsc(e) || (under && openedAfter(id))) return
      if ((under && escTailTakes(e)) || latest.current(e) !== false) claim(e)
    }
    const html = document.documentElement
    html.addEventListener('keydown', onKey)
    keepTailLast(html)
    return () => {
      openNow.delete(id)
      html.removeEventListener('keydown', onKey)
    }
  }, [active])
}

export function onEscape(run: () => void): (e: ReactKeyboardEvent) => void {
  return (e) => {
    if (!freeEsc(e)) return
    claim(e)
    if (!escTailTakes(e)) run()
  }
}

export function onFilterEscape(query: string, clear: () => void): (e: ReactKeyboardEvent) => void {
  return (e) => {
    if (!query || !freeEsc(e)) return
    claim(e)
    clear()
  }
}
