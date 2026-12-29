// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, useState, type RefObject } from 'react'
import { layoutRect } from '../../../fontScale'
import { panelStill } from './panelStill'

export type ExpandStage = 'arm' | 'on' | 'out'

const SLIDE_MS = 380
const TRAVEL_MS = 340

export function useExpandStage(active: boolean, slideOut = true): ExpandStage | null {
  const [stage, setStage] = useState<ExpandStage | null>(null)

  useLayoutEffect(() => {
    if (panelStill()) return void setStage(active ? 'on' : null)
    if (active) {
      setStage('arm')
      let raf2 = 0
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setStage('on'))
      })
      return () => {
        cancelAnimationFrame(raf1)
        cancelAnimationFrame(raf2)
      }
    }
    if (!slideOut) return void setStage(null)
    setStage((st) => (st == null ? null : 'out'))
    const t = setTimeout(() => setStage(null), SLIDE_MS)
    return () => clearTimeout(t)
  }, [active])

  return stage
}

export function useFullSlide(stage: ExpandStage | null, frame: RefObject<HTMLElement | null>): void {
  const phase = stage == null ? null : stage === 'out' ? 'out' : 'in'
  useLayoutEffect(() => {
    const el = frame.current
    if (!phase || !el?.parentElement || panelStill() || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const box = layoutRect(el)
    const col = el.querySelector('.lt-split:not(.alone) > .lt-col')
    const travel = Math.min(layoutRect(el.parentElement).left - box.left, box.width - (col ? layoutRect(col).width : 0))
    const away = `translateX(${travel}px)`
    const frames = phase === 'in' ? [{ transform: away }, { transform: 'none' }] : [{ transform: 'none' }, { transform: away }]
    const easing = getComputedStyle(document.documentElement).getPropertyValue('--ease').trim() || 'ease'
    const slide = el.animate(frames, { duration: TRAVEL_MS, easing, fill: phase === 'in' ? 'backwards' : 'forwards' })
    return () => slide.cancel()
  }, [phase, frame])
}
