// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { docZoom } from '../../fontScale'
import { useDismiss } from '../lib/overlay/useDismiss'
import { isComposing } from '../lib/keyboard'
import { claim, focusChecked, menuItems, roveMenu } from '../lib/menu-nav'

export interface MenuPos {
  x: number
  y: number
  fromKeyboard?: boolean
}

type Corner = 'at' | 'endAt' | 'up' | 'beside'

export function usePinnedAt(
  ref: React.RefObject<HTMLElement | null>,
  pos: MenuPos,
  corner: Corner = 'at'
): { top: number; left: number } {
  const [style, setStyle] = useState<{ top: number; left: number }>(() => ({
    top: (pos.y + 4) / docZoom(),
    left: pos.x / docZoom()
  }))

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const z = docZoom()
    const w = el.offsetWidth * z
    const h = el.offsetHeight * z
    const [x, y]: [number, number] = {
      at: [pos.x, pos.y],
      endAt: [pos.x - w, pos.y - h - 4],
      up: [pos.x, pos.y - h - 4],
      beside: [pos.x - w, pos.y - 4]
    }[corner] as [number, number]
    setStyle({
      top: Math.max(4, Math.min(y + 4, window.innerHeight - h - 8)) / z,
      left: Math.max(4, Math.min(x, window.innerWidth - w - 8)) / z
    })
  }, [ref, pos, corner])

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined
    const keepFootInWindow = new ResizeObserver(() => {
      const lowest = Math.max(4, window.innerHeight - ref.current!.offsetHeight * docZoom() - 8) / docZoom()
      setStyle((was) => (was.top > lowest ? { ...was, top: lowest } : was))
    })
    keepFootInWindow.observe(ref.current!)
    return () => keepFootInWindow.disconnect()
  }, [ref])

  return style
}

const TOP = ':scope > button, :scope > [role="group"] > button, :scope > .rail-sub > .rail-sub-trigger'
const SUB = ':scope > button, :scope > [role="group"] > button'

function useMenuRoles(ref: React.RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const menu = ref.current!
    if (!menu.querySelector(TOP)) return
    menu.setAttribute('role', 'menu')
    for (const el of menu.querySelectorAll(`${TOP}, :scope > .rail-sub > .rail-submenu > button`))
      if (!el.hasAttribute('role')) el.setAttribute('role', 'menuitem')
    for (const el of menu.querySelectorAll(':scope > .rail-div, :scope > .rail-sub > .rail-submenu > .rail-div'))
      el.setAttribute('role', 'separator')
  })
}

function useKeyboardOpen(ref: React.RefObject<HTMLDivElement | null>, on: boolean): void {
  const [before] = useState(() => document.activeElement)
  useLayoutEffect(() => {
    if (!on) return
    const menu = ref.current!
    const autofocused = menu.contains(document.activeElement)
    const opener = (autofocused ? before : document.activeElement) as HTMLElement | null
    menuItems(menu, TOP)[0]?.focus()
    return () => {
      const now = document.activeElement
      if (opener?.isConnected && (now === document.body || menu.contains(now))) opener.focus()
    }
  }, [])
}

export function RailMenu({
  pos,
  onClose,
  className,
  endAt,
  up,
  beside,
  menuRef,
  alsoInside = [],
  children
}: {
  pos: MenuPos
  onClose: () => void
  className?: string | undefined
  endAt?: boolean
  up?: boolean
  beside?: boolean
  menuRef?: React.RefObject<HTMLDivElement | null>
  alsoInside?: readonly React.RefObject<HTMLElement | null>[]
  children: React.ReactNode
}) {
  const own = useRef<HTMLDivElement>(null)
  const ref = menuRef ?? own
  const style = usePinnedAt(ref, pos, endAt ? 'endAt' : up ? 'up' : beside ? 'beside' : 'at')
  useMenuRoles(ref)
  useKeyboardOpen(ref, !!pos.fromKeyboard)
  const onKeyDown = (e: KeyboardEvent): void => {
    if (ref.current!.getAttribute('role') === 'menu') roveMenu(e, menuItems(ref.current!, TOP))
  }

  useDismiss(true, [ref, ...alsoInside], onClose)

  return createPortal(
    <div
      className={className ? `rail-menu ${className}` : 'rail-menu'}
      ref={ref}
      style={style}
      onKeyDown={onKeyDown}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {children}
    </div>,
    document.body
  )
}

const SUB_TOP = -5
const WINDOW_GAP = 8

const OPENS_SUB = new Set(['ArrowRight', 'Enter', ' '])

export function RailSubMenu({
  icon,
  label,
  value,
  className,
  children
}: {
  icon: React.ReactNode
  label: string
  value?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [toLeft, setToLeft] = useState(false)
  const [top, setTop] = useState(SUB_TOP)
  const trigger = useRef<HTMLButtonElement>(null)
  const sub = useRef<HTMLDivElement>(null)
  const place = (): void => {
    const z = docZoom()
    const { offsetWidth, offsetHeight } = sub.current!
    const row = trigger.current!.getBoundingClientRect()
    setToLeft(row.right + offsetWidth * z + WINDOW_GAP > window.innerWidth)
    setTop(Math.min(SUB_TOP, (window.innerHeight - WINDOW_GAP - row.top) / z - offsetHeight))
  }
  useLayoutEffect(() => {
    if (!open) return
    place()
    focusChecked(sub.current!, SUB)
  }, [open])

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || isComposing(e)) return
    if (!sub.current!.contains(e.target as Node)) return openFromTrigger(e)
    if (e.key !== 'ArrowLeft' && e.key !== 'Escape') return void roveMenu(e, menuItems(sub.current!, SUB))
    claim(e)
    setOpen(false)
    trigger.current!.focus()
  }
  const openFromTrigger = (e: KeyboardEvent): void => {
    if (!OPENS_SUB.has(e.key)) return
    claim(e)
    if (open) focusChecked(sub.current!, SUB)
    else setOpen(true)
  }

  return (
    <div
      className={`rail-sub${open ? ' open' : ''}${className ? ` ${className}` : ''}`}
      onKeyDown={onKeyDown}
      onPointerEnter={place}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <button ref={trigger} className="rail-sub-trigger" role="menuitem" aria-haspopup="menu" aria-expanded={open}>
        {icon}
        {label}
        {value}
        <span className="rail-chev">›</span>
      </button>
      <div ref={sub} className={`rail-submenu${toLeft ? ' to-left' : ''}`} role="menu" aria-label={label} style={{ top }}>
        {children}
      </div>
    </div>
  )
}

