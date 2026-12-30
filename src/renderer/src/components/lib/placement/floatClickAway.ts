// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'

const OWN_JOB =
  'a, button, input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="treeitem"], [data-tab], .fref, .iref'

export function floatClickCloses(target: Element | null, selection: Selection | null): boolean {
  if (!target || !target.closest('.main, .sidebar')) return false
  if (selection && !selection.isCollapsed) return false
  return !target.closest(OWN_JOB)
}

export function useFloatClickAway(active: boolean, close: () => void): void {
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!active) return
    const onClick = (e: MouseEvent): void => {
      if (floatClickCloses(e.target instanceof Element ? e.target : null, window.getSelection())) closeRef.current()
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [active])
}
