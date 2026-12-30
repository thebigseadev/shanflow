// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, type ReactNode } from 'react'
import type { InWindowPlacement, PlacementMode } from './mode'
import type { PlacementWaiting } from './PlacementSwitcher'
import { SurfaceHead, type SurfaceHeadBack } from './SurfaceHead'
import { ToolEdge } from './ToolEdge'
import { floatWidth } from './widths'
import { useFullSlide, type ExpandStage } from './useExpandStage'
import { useFloatClickAway } from './floatClickAway'
import { useStillFrame } from './panelStill'
import { usePopoverMotion, type PopoverMotion } from './popoverMotion'
import { focusMessageBox, usePopoverCard } from './popoverCard'
import { isComposing } from '../keyboard'
import { useT } from '../../../i18n'

export interface PlacementHeadProps {
  title: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  itemHead?: ReactNode
  head?: ReactNode
  focusHint?: ReactNode
  backLabel?: ReactNode
  backTitle?: string
  onBack?: () => void
  lead?: ReactNode
}

export interface PlacementShellProps extends PopoverMotion, PlacementHeadProps {
  placement: InWindowPlacement
  allowedModes: PlacementMode[]
  onPlacement: (m: PlacementMode) => void
  label: string
  waiting?: PlacementWaiting
  widthTool?: string
  floatOpening?: string
  dockFocusRing?: boolean
  onDockEscape?: () => void
  contentOwnsEscape?: boolean
  onClose: () => void
  closeTitle: string
  closeInDock?: boolean
  overlayAbove?: (() => boolean) | undefined
  className?: string | undefined
  modal?: boolean
  onPopoverEscape?: ((focusInside: boolean) => boolean | void) | undefined
  aside?: ReactNode
  fullStage?: ExpandStage
  children: ReactNode
}

function claim(e: KeyboardEvent): void {
  e.preventDefault()
  e.stopPropagation()
}

interface EscContext {
  shift: boolean
  inside: boolean
  placement: InWindowPlacement
  shell: boolean
  dockHandler: boolean
}

const besideThread = (p: InWindowPlacement): boolean => p === 'dock' || p === 'bottom'

function ownsEscape(c: EscContext): boolean {
  if (c.shell && c.inside && !c.shift) return false
  if (!besideThread(c.placement)) return true
  return c.inside && (c.dockHandler || c.shell)
}

function useShellEscape(root: React.RefObject<HTMLElement | null>, p: PlacementShellProps, card: boolean): void {
  const { placement, allowedModes, onClose, onDockEscape, onPlacement, contentOwnsEscape = false } = p
  const overlayAboveRef = useRef(p.overlayAbove)
  overlayAboveRef.current = p.overlayAbove
  useEffect(() => {
    if (card) return
    const overlay = placement === 'popover' || placement === 'float'
    const dockEscape = onDockEscape ?? focusMessageBox
    function onKey(e: KeyboardEvent): void {
      if (e.key !== 'Escape' || e.defaultPrevented || isComposing(e)) return
      if (overlayAboveRef.current?.() || root.current?.querySelector('.vm.open')) return
      const inside = root.current?.contains(document.activeElement) === true
      if (!ownsEscape({ shift: e.shiftKey, inside, placement, shell: contentOwnsEscape, dockHandler: !!onDockEscape })) return
      claim(e)
      if (overlay) onClose()
      else if (besideThread(placement)) dockEscape()
      else if (allowedModes.includes('dock')) onPlacement('dock')
      else onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [root, card, placement, allowedModes, onClose, onDockEscape, onPlacement, contentOwnsEscape])
}

export function PlacementShell(props: PlacementShellProps): React.JSX.Element {
  const { placement, allowedModes, onPlacement, label, title, meta, actions, waiting, widthTool } = props
  const { head, backLabel, backTitle, onBack, onClose, closeTitle } = props
  const rootRef = useRef<HTMLElement>(null)
  useFloatClickAway(placement === 'float', onClose)
  useStillFrame(rootRef, placement)
  useShellEscape(rootRef, props, placement === 'popover' && !props.modal)

  const cls = props.className ? ` ${props.className}` : ''
  const switcher = {
    placement,
    allowedModes,
    onPlacement,
    switcherLabel: `${label} placement`,
    waiting
  }

  const back = onBack ? { label: backLabel, title: backTitle, onClick: onBack } : undefined
  const overlayHead = (
    <>
      {head ?? <SurfaceHead title={title} meta={meta} lead={props.lead} back={back} actions={actions} {...switcher} onClose={onClose} closeTitle={closeTitle} />}
      {props.itemHead}
    </>
  )

  if (placement === 'popover') return <PopoverShell p={props} rootRef={rootRef} head={overlayHead} />

  if (placement === 'float')
    return (
      <aside
        ref={rootRef}
        className={`ladder-float${props.aside ? ' has-aside' : ''}${cls}`}
        data-region="panel"
        tabIndex={-1}
        role="dialog"
        aria-label={label}
        {...(widthTool ? { style: { width: floatWidth(widthTool, props.floatOpening ?? 'min(720px, 56%)') } } : {})}
      >
        {widthTool && <ToolEdge className="float-edge" tool={widthTool} slot="float" pane={() => rootRef.current} />}
        <WithAside aside={props.aside}>
          {overlayHead}
          <div className="ladder-body">{props.children}</div>
        </WithAside>
      </aside>
    )

  return <DockedShell p={props} rootRef={rootRef} switcher={switcher} back={back} />
}

function PopoverShell({ p, rootRef, head }: { p: PlacementShellProps; rootRef: React.RefObject<HTMLElement | null>; head: ReactNode }): React.JSX.Element {
  const { label, onClose, modal = false } = p
  usePopoverCard(rootRef, !modal, { yields: p.overlayAbove, run: p.onPopoverEscape ?? (() => onClose()) })
  const motion = usePopoverMotion(rootRef, label, p)
  return (
    <>
      {}
      {modal && <div className="ladder-scrim" onClick={(e) => e.detail < 2 && onClose()} />}
      <aside
        ref={rootRef}
        className={`ladder-popover${modal ? '' : ' stays'}${p.className ? ` ${p.className}` : ''}`}
        data-region="panel"
        tabIndex={-1}
        role="dialog"
        aria-modal={modal || undefined}
        aria-label={label}
        {...motion.props}
      >
        {head}
        <div className="ladder-body">{p.children}</div>
        {motion.grips}
      </aside>
    </>
  )
}

interface Switcher {
  placement: InWindowPlacement
  allowedModes: PlacementMode[]
  onPlacement: (m: PlacementMode) => void
  switcherLabel: string
  waiting: PlacementWaiting | undefined
}

function DockedShell({
  p,
  rootRef,
  switcher,
  back
}: {
  p: PlacementShellProps
  rootRef: React.RefObject<HTMLElement | null>
  switcher: Switcher
  back: SurfaceHeadBack | undefined
}): React.JSX.Element {
  const { label, title, meta, actions, focusHint, dockFocusRing, onClose, closeTitle, closeInDock = false } = p
  const t = useT()
  const full = p.placement === 'full'
  const bottom = p.placement === 'bottom'
  const { aside } = p
  useFullSlide(p.fullStage ?? null, rootRef)
  const main = (
    <>
      {p.head ?? (
        <SurfaceHead
          dock
          title={title}
          lead={p.lead}
          back={back}
          actions={actions}
          focusHint={full ? undefined : focusHint}
          {...switcher}
          {...(closeInDock ? { onClose, closeTitle } : {})}
        />
      )}
      {p.itemHead}
      {meta && <div className="ladder-meta">{meta}</div>}
      <div className="ladder-body">{p.children}</div>
    </>
  )
  return (
    <section
      ref={rootRef}
      className={`ladder-dock${full ? ' full' : ''}${p.fullStage ? ' over-dock' : ''}${bottom ? ' bottom' : ''}${aside ? ' has-aside' : ''}${dockFocusRing ? ' has-focus-ring' : ''}${p.className ? ` ${p.className}` : ''}`}
      data-region="panel"
      tabIndex={-1}
      aria-label={t('chrome.placement.docked', { label, where: full ? 'full' : bottom ? 'bottom' : 'dock' })}
    >
      <WithAside aside={aside}>{main}</WithAside>
    </section>
  )
}

function WithAside({ aside, children }: { aside: ReactNode; children: ReactNode }): React.JSX.Element {
  if (aside === undefined) return <>{children}</>
  return (
    <>
      {aside}
      <div className="ladder-main">{children}</div>
    </>
  )
}
