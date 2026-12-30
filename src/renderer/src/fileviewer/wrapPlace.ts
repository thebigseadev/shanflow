// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { docZoom } from '../fontScale'

interface Place {
  line: string
  shareAbove: number
}

const rowsOf = (body: HTMLElement): HTMLElement[] => [...body.querySelectorAll<HTMLElement>('.fv-line[data-n]')]

function placeOf(body: HTMLElement): Place | null {
  const top = body.getBoundingClientRect().top
  const row = rowsOf(body).find((r) => r.getBoundingClientRect().bottom > top + 1)
  if (!row) return null
  const box = row.getBoundingClientRect()
  return { line: row.dataset['n']!, shareAbove: Math.max(0, top - box.top) / box.height }
}

function goTo(body: HTMLElement, { line, shareAbove }: Place): void {
  const box = body.querySelector(`.fv-line[data-n="${line}"]`)?.getBoundingClientRect()
  if (box) body.scrollTop += (box.top + shareAbove * box.height - body.getBoundingClientRect().top) / docZoom()
}

export function useWrapPlace(bodyRef: RefObject<HTMLElement | null>, wrap: boolean): () => void {
  const held = useRef<Place | null>(null)
  useLayoutEffect(() => {
    if (held.current) goTo(bodyRef.current!, held.current)
    held.current = null
  }, [bodyRef, wrap])
  return () => {
    held.current = placeOf(bodyRef.current!)
  }
}
