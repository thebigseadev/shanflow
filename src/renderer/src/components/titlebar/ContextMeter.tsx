// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { sessionEngineOf } from '../../store/context-window'
import { useAppPopover } from '../lib/overlay/useAppPopover'
import { trace } from '../lib/trace'
import { lastBurnOf } from '../lib/burn'
import { contextReadout, fmtCount } from './context-readout'
import { ContextPanel } from './ContextPanel'
import { CodexContextPanel } from './CodexContextPanel'
import { useT } from '../../i18n'

const log = trace('app')

export function ContextMeter() {
  const t = useT()
  const activeId = useStore((s) => s.activeId)
  const usage = useStore((s) => (activeId ? s.usage[activeId] : undefined))
  const modelValue = useStore((s) => (activeId ? s.effectiveOptions(activeId).model : null))
  const ceiling = useStore((s) => (activeId ? s.effectiveOptions(activeId).autoCompactCeiling : 0))
  const compactAt = useStore((s) => (activeId ? s.effectiveOptions(activeId).compactAt : undefined))
  const lastBurn = useStore((s) => s.sessions.find((x) => x.id === activeId)?.lastBurn)
  const engine = useStore((s) => sessionEngineOf(s, activeId))
  const { open, ref, setOpen } = useAppPopover()
  const [pinned, setPinned] = useState(false)
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const clearHoverTimers = (): void => {
    clearTimeout(openTimer.current)
    clearTimeout(closeTimer.current)
  }
  const openOnHover = (): void => {
    clearHoverTimers()
    openTimer.current = setTimeout(() => setOpen(true), 90)
  }
  const closeOnLeave = (): void => {
    clearTimeout(openTimer.current)
    if (pinned) return
    closeTimer.current = setTimeout(() => setOpen(false), 200)
  }
  const toggleOpen = (): void => {
    clearHoverTimers()
    const next = !pinned
    log('context-meter', { open: next })
    setPinned(next)
    setOpen(next)
  }
  useEffect(() => () => clearHoverTimers(), [])

  useEffect(() => {
    if (!open) setPinned(false)
  }, [open])

  const panelPing = useStore((s) => s.contextPanelPing)
  useEffect(() => {
    if (panelPing > 0) {
      setOpen(true)
      setPinned(true)
    }
  }, [panelPing])

  const burn = engine !== 'claude' ? null : lastBurnOf({ lastBurn }, usage, modelValue ?? undefined)

  const lastBurnTokens = useRef<number | null>(null)
  useEffect(() => {
    const t = burn?.tokens ?? null
    if (t !== lastBurnTokens.current) {
      lastBurnTokens.current = t
      if (t != null) log('burn-latch', { sessionId: activeId, tokens: t })
    }
  }, [burn?.tokens, activeId])

  const sizeUnknown = engine === 'antigravity' && usage?.contextTokens === 0
  if (!usage || !activeId || sizeUnknown) return null
  const readout = contextReadout(usage, ceiling, engine, compactAt)
  const tokens = fmtCount(usage.contextTokens)

  return (
    <div
      className={`context-meter${open ? ' expanded' : ''}`}
      ref={ref}
      onMouseEnter={openOnHover}
      onMouseLeave={closeOnLeave}
    >
      <div className="usage-cluster">
        <button
          className="ctx"
          onClick={toggleOpen}
          aria-haspopup="true"
          aria-expanded={open}
          aria-label={
            readout.known
              ? t('chrome.ctx.meterLabel', { tokens, window: fmtCount(readout.window), pct: readout.pct })
              : t('chrome.ctx.meterLabelUnknown', { tokens })
          }
        >
          <span className="num">{tokens}</span>
          {readout.known && (
            <span className="bar">
              <i style={{ width: `${readout.pct}%` }} />
            </span>
          )}
        </button>
      </div>
      <div
        className="context-panel"
        role="dialog"
        aria-label={t('chrome.ctx.panelLabel')}
        inert={!open}
        onPointerDown={() => setPinned(true)}
      >
        {engine !== 'claude' ? (
          <CodexContextPanel sessionId={activeId} usage={usage} readout={readout} engine={engine} />
        ) : (
          <ContextPanel
            sessionId={activeId}
            usage={usage}
            readout={readout}
            burn={burn}
            onLeave={() => setOpen(false)}
          />
        )}
      </div>
    </div>
  )
}
