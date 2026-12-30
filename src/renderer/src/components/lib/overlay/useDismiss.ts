// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'
import { useEscape } from './escape'

export interface DismissOptions {
  yieldWhen?: (() => boolean) | undefined
}

type InsideRef = React.RefObject<HTMLElement | null>

export function useDismiss(
  active: boolean,
  inside: InsideRef | readonly InsideRef[],
  onDismiss: () => void,
  options?: DismissOptions
): void {
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  const yields = useRef(options?.yieldWhen)
  yields.current = options?.yieldWhen
  const within = useRef(inside)
  within.current = inside
  const pointerOpener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!active) return
    const el = document.activeElement as HTMLElement | null
    pointerOpener.current = el && el !== document.body && !el.matches(':focus-visible') ? el : null
    const onDown = (e: MouseEvent): void => {
      const refs = Array.isArray(within.current) ? within.current : [within.current]
      if (!refs.some((r) => r.current?.contains(e.target as Node))) dismiss.current()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [active])

  useEscape(active, () => {
    if (yields.current?.()) return false
    dismiss.current()
    const opener = pointerOpener.current
    if (opener && document.activeElement === opener) opener.blur()
    return true
  })
}
