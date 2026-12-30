// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useContext, type ReactNode } from 'react'
import { CloseReachContext } from './closeReach'
import { PlacementSwitcher, type PlacementWaiting } from './PlacementSwitcher'
import type { PlacementMode } from './mode'

export interface SurfaceHeadBack {
  label?: ReactNode | undefined
  title?: string | undefined
  onClick: () => void
}

export function SurfaceHead({
  dock = false,
  title,
  meta,
  lead,
  back,
  actions,
  focusHint,
  placement,
  allowedModes,
  onPlacement,
  switcherLabel,
  waiting,
  onClose,
  closeTitle
}: {
  dock?: boolean | undefined
  title: ReactNode
  meta?: ReactNode | undefined
  lead?: ReactNode | undefined
  back?: SurfaceHeadBack | undefined
  actions?: ReactNode | undefined
  focusHint?: ReactNode | undefined
  placement: PlacementMode
  allowedModes: PlacementMode[]
  onPlacement: (m: PlacementMode) => void
  switcherLabel: string
  waiting?: PlacementWaiting | undefined
  onClose?: (() => void) | undefined
  closeTitle?: string | undefined
}): React.JSX.Element {
  const reach = useContext(CloseReachContext)(placement)
  return (
    <div className={dock ? 'ladder-head dock' : 'ladder-head'}>
      {lead}
      {back && (
        <button className="back-btn" data-tip={back.title} aria-label={back.title} onClick={back.onClick}>
          <svg viewBox="0 0 12 12">
            <path d="M7.5 2L3.5 6l4 4" />
          </svg>
          {back.label && <span className="bk-word">{back.label}</span>}
        </button>
      )}
      {title}
      {meta}
      <span className="right">
        {focusHint}
        {actions}
        <PlacementSwitcher
          placement={placement}
          allowedModes={allowedModes}
          onPlacement={onPlacement}
          label={switcherLabel}
          {...(waiting ? { waiting } : {})}
        />
        {onClose && (
          <button className="x-btn" data-tip={closeTitle} data-tip-more={reach} aria-label={closeTitle} onClick={onClose}>
            ✕
          </button>
        )}
      </span>
    </div>
  )
}
