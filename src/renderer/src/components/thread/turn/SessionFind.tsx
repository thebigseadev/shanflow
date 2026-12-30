// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useStore } from '../../../store'
import { FileFindBar } from '../../FileFindBar'
import { focusFindField, useFindTarget } from '../../../shortcuts/findTargets'
import { trace } from '../../lib/trace'
import { openFoldHolding } from './TurnFold'
import { useT } from '../../../i18n'
import { findRanges, paintRanges } from '../../lib/findRanges'
import { openClampHiding } from '../../lib/useClampOverflow'

const log = trace('thread')

const HL_ALL = 'session-find'
const HL_CUR = 'session-find-cur'

export function SessionFind({
  sessionId,
  colRef,
  reveal,
  showWhole
}: {
  sessionId: string
  colRef: RefObject<HTMLDivElement | null>
  reveal: (el: Element, how: ScrollIntoViewOptions) => void
  showWhole: (on: boolean) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const [total, setTotal] = useState(0)
  const [scan, setScan] = useState(0)
  const ranges = useRef<Range[]>([])
  const barRef = useRef<HTMLDivElement>(null)
  const kept = useRef(false)
  const length = useStore((s) => s.threads[sessionId]?.length ?? 0)

  useFindTarget(
    {
      holds: () => !!colRef.current?.closest('.thread')?.contains(document.activeElement),
      isOpen: () => open,
      open: () => {
        const seed = window.getSelection()?.toString().split('\n')[0] ?? ''
        log('find-open', { seeded: seed.length > 0 })
        setOpen(true)
        if (seed) setQuery(seed)
        focusFindField(barRef.current?.querySelector('input'))
      },
      next: () => step(1),
      prev: () => step(-1)
    },
    true
  )

  useEffect(() => {
    showWhole(open)
  }, [open])

  useEffect(() => {
    const root = colRef.current
    if (!open || !root) return
    let frame = 0
    const watch = new MutationObserver(() => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        setScan((n) => n + 1)
      })
    })
    watch.observe(root, { childList: true, subtree: true, characterData: true })
    return () => {
      watch.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [open, colRef])

  const current = (): Range | undefined => ranges.current[Math.min(activeIdx, ranges.current.length - 1)]

  useEffect(() => {
    const root = colRef.current
    if (!open || !query || !root) {
      ranges.current = []
      setTotal(0)
      paintRanges(HL_ALL, HL_CUR, [], 0)
      return
    }
    const prev = current()
    ranges.current = findRanges(root, query, '.katex-mathml')
    setTotal(ranges.current.length)
    const at = prev
      ? ranges.current.findIndex((r) => r.startContainer === prev.startContainer && r.startOffset === prev.startOffset)
      : -1
    if (at >= 0 && at !== activeIdx) kept.current = true
    setActiveIdx((i) => (at >= 0 ? at : Math.max(0, Math.min(i, ranges.current.length - 1))))
  }, [open, query, length, scan, colRef])

  useEffect(() => setActiveIdx(0), [open, query])

  useEffect(() => {
    paintRanges(HL_ALL, HL_CUR, ranges.current, Math.min(activeIdx, ranges.current.length - 1))
  }, [activeIdx, total, open, query, scan])

  useEffect(() => {
    const cur = current()
    if (kept.current) {
      kept.current = false
      return
    }
    if (!cur) return
    let frame = 0
    const show = () => {
      if (openFoldHolding(cur.startContainer) || openClampHiding(cur)) frame = requestAnimationFrame(show)
      else reveal(cur.startContainer.parentElement!, { block: 'center' })
    }
    show()
    return () => cancelAnimationFrame(frame)
  }, [activeIdx, open, query])

  const step = (dir: 1 | -1) => {
    const n = ranges.current.length
    if (!n) return
    log('find-step', { dir: dir > 0 ? 'next' : 'prev' })
    setActiveIdx((i) => (i + dir + n) % n)
  }

  const close = () => {
    log('find-close')
    setOpen(false)
    setQuery('')
  }

  if (!open) return null
  return (
    <div className="thread-find" ref={barRef}>
      <FileFindBar
        label={t('thread.find.label')}
        query={query}
        count={{ cur: total ? Math.min(activeIdx, total - 1) + 1 : 0, total }}
        onQuery={(q) => {
          ranges.current = []
          setActiveIdx(0)
          setQuery(q)
        }}
        onNext={() => step(1)}
        onPrev={() => step(-1)}
        onClose={close}
      />
    </div>
  )
}
