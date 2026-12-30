// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, useState, type RefObject } from 'react'

const openers = new WeakMap<Element, () => void>()

export function useFindOpens(ref: RefObject<HTMLDivElement | null>, open: () => void): void {
  useLayoutEffect(() => void openers.set(ref.current!, open))
}

export function openClampHiding(match: Range): boolean {
  const text = match.startContainer.parentElement!.closest('.clamped')
  if (!text || match.getBoundingClientRect().bottom <= text.getBoundingClientRect().bottom) return false
  openers.get(text)!()
  return true
}

export function useClampOverflow(ref: RefObject<HTMLDivElement | null>, body: string): boolean {
  const [overflows, setOverflows] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = (): void => {
      const open = !el.classList.contains('clamped')
      if (open) el.classList.add('clamped')
      const over = el.scrollHeight - el.clientHeight > 1
      if (open) el.classList.remove('clamped')
      setOverflows(over)
    }
    if (el.checkVisibility?.({ contentVisibilityAuto: true }) ?? true) measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, body])
  return overflows
}
