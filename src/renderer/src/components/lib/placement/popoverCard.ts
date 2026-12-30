// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, type RefObject } from 'react'
import { docZoom, layoutRect } from '../../../fontScale'
import { useEscape } from '../overlay/escape'
import { panelStill } from './panelStill'

export function focusMessageBox(): void {
  document.querySelector<HTMLElement>('.composer-wrap [contenteditable="true"]')?.focus()
}

const messageBox = (): Element | null => document.querySelector('.composer-wrap .cbox')

function useAboveMessageBox(on: boolean): void {
  useLayoutEffect(() => {
    if (!on || !messageBox()) return
    const root = document.documentElement.style
    let box: Element | null = null
    const measure = (): void => {
      const now = messageBox()
      if (now && now !== box) follow(now)
      if (now) root.setProperty('--pop-bottom', `${innerHeight / docZoom() - layoutRect(now).top}px`)
    }
    const ro = new ResizeObserver(measure)
    const follow = (now: Element): void => {
      box = now
      ro.disconnect()
      ro.observe(now)
      ro.observe(now.closest('.main') ?? now)
    }
    measure()
    addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      removeEventListener('resize', measure)
      root.removeProperty('--pop-bottom')
    }
  }, [on])
}

export interface PopoverEsc {
  yields?: (() => boolean) | undefined
  run(focusInside: boolean): boolean | void
}

const pageInItsOwnLayer = (card: HTMLElement, at: Element): boolean => card.matches('.brw') && at.matches('webview[data-page]')

const focusHeld = (card: HTMLElement): Element | null => {
  const at = document.activeElement
  return at && (card.contains(at) || pageInItsOwnLayer(card, at)) ? at : null
}

function giveBack(card: HTMLElement): void {
  const held = focusHeld(card)
  if (!held) return
  queueMicrotask(() => {
    const now = document.activeElement
    if (!now || now === document.body || now === held) focusMessageBox()
  })
}

export function usePopoverCard(ref: RefObject<HTMLElement | null>, on: boolean, esc: PopoverEsc): void {
  useAboveMessageBox(on)
  useEscape(
    on,
    () => {
      const card = ref.current!
      if (esc.yields?.() || card.querySelector('.vm.open')) return false
      return esc.run(focusHeld(card) !== null)
    },
    true
  )
  useEffect(() => {
    if (on && !panelStill() && !focusHeld(ref.current!)) ref.current!.focus()
  }, [ref, on])
  useLayoutEffect(() => {
    const card = ref.current
    if (!on || !card) return
    return () => giveBack(card)
  }, [ref, on])
}
