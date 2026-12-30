// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { trace } from '../components/lib/trace'
import { findRanges, paintRanges } from '../components/lib/findRanges'
import { docZoom } from '../fontScale'
import { focusFindField, useFindTarget } from '../shortcuts/findTargets'
import type { FileFind, LineRange } from './fileFind'

const log = trace('fileviewer')
const HL_ALL = 'reader-find'
const HL_CUR = 'reader-find-cur'
const BAR = '.qo-find'
const NO_LINES = new Map<number, LineRange[]>()

function reveal(scroller: HTMLElement, r: Range): void {
  const box = r.getBoundingClientRect?.()
  const view = scroller.getBoundingClientRect()
  if (!box || (box.top >= view.top && box.bottom <= view.bottom)) return
  scroller.scrollTop += (box.top - view.top - view.height / 2) / docZoom()
}

const outsideBar = (r: MutationRecord): boolean =>
  !(r.target instanceof Element ? r.target : r.target.parentElement)?.closest(BAR)

export function usePageFind(root: RefObject<HTMLElement | null>, text: string | undefined): FileFind {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const [total, setTotal] = useState(0)
  const ranges = useRef<Range[]>([])
  const at = useRef(0)
  const painted = useRef(false)
  const paint = (idx: number): void => {
    if (!ranges.current.length && !painted.current) return
    paintRanges(HL_ALL, HL_CUR, ranges.current, idx)
    painted.current = ranges.current.length > 0
  }

  useEffect(() => setOpen(false), [text])
  useEffect(() => setActiveIdx(0), [query, text])

  useEffect(() => {
    const el = root.current
    const rescan = (): void => {
      ranges.current = el && open && query ? findRanges(el, query, `${BAR}, .katex-mathml`) : []
      setTotal(ranges.current.length)
      paint(Math.min(at.current, ranges.current.length - 1))
    }
    rescan()
    if (!el || !open || !query) return
    const watch = new MutationObserver((records) => records.some(outsideBar) && rescan())
    watch.observe(el, { childList: true, subtree: true, characterData: true })
    return () => watch.disconnect()
  }, [open, query, text, root])

  const active = total ? Math.min(activeIdx, total - 1) : 0
  useEffect(() => {
    at.current = active
    paint(active)
    const el = root.current
    const r = ranges.current[active]
    if (el && r && query) reveal(el, r)
  }, [active, total, query, root])
  useEffect(
    () => () => {
      ranges.current = []
      paint(0)
    },
    []
  )

  const find: FileFind = {
    open,
    query,
    count: { cur: total ? active + 1 : 0, total },
    byLine: NO_LINES,
    activeLine: undefined,
    openWith: (seed) => {
      log('page-find-open', { seeded: seed.length > 0 })
      setOpen(true)
      setQuery(seed)
    },
    setQuery,
    next: () => total && setActiveIdx((active + 1) % total),
    prev: () => total && setActiveIdx((active - 1 + total) % total),
    close: () => {
      setOpen(false)
      setQuery('')
    }
  }
  useFindTarget({
    holds: () => text != null && !!root.current?.contains(document.activeElement),
    isOpen: () => open,
    open: () => {
      if (open) focusFindField(root.current?.querySelector<HTMLInputElement>('.qo-find-input'))
      else find.openWith(query)
    },
    next: find.next,
    prev: find.prev
  })
  return find
}
