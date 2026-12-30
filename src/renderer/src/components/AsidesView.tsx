// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect } from 'react'
import { useStore } from '../store'
import { asideAt } from '../store/aside-selectors'
import { docZoom, layoutRect } from '../fontScale'
import { AsidesPanel } from './asides/AsidesPanel'
import { useT } from '../i18n'

function useComposerCorner(on: boolean): void {
  useLayoutEffect(() => {
    const box = on ? document.querySelector('.composer-wrap .cbox') : null
    if (!box) return
    const root = document.documentElement.style
    const measure = (): void => {
      const r = layoutRect(box)
      root.setProperty('--aside-bottom', `${innerHeight / docZoom() - r.top}px`)
      root.setProperty('--aside-right', `${innerWidth / docZoom() - r.right}px`)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      removeEventListener('resize', measure)
      root.removeProperty('--aside-bottom')
      root.removeProperty('--aside-right')
    }
  }, [on])
}

export function AsidesView() {
  const activeId = useStore((s) => s.activeId)
  const at = useStore(asideAt)
  useComposerCorner(at === 'popover')
  if (!at || !activeId) return null
  return <AsidesPanel key={activeId} sessionId={activeId} placement={at} />
}

export function AsidesDock() {
  const activeId = useStore((s) => s.activeId)
  const t = useT()
  if (!activeId) return <div className="ov-empty">{t('chrome.details.noSession')}</div>
  return <AsidesPanel key={activeId} sessionId={activeId} placement="dock" />
}
