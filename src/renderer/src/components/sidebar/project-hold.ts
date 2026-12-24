// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { docZoom } from '../../fontScale'

export const projectHead = (id: string): HTMLElement => document.querySelector<HTMLElement>(`.proj[data-proj="${id}"] > .proj-h`)!

export const sideScroll = (id: string): HTMLElement => projectHead(id).closest<HTMLElement>('.side-scroll')!

export const headTop = (id: string): number => projectHead(id).getBoundingClientRect().top

export function holdAt(id: string, y: number, room = false): void {
  const scroll = sideScroll(id)
  const [above, below] = scroll.querySelectorAll<HTMLElement>('.proj-room') as unknown as [HTMLElement, HTMLElement]
  above.style.height = below.style.height = '0px'
  const to = scroll.scrollTop + (headTop(id) - y) / docZoom()
  const listEnd = scroll.scrollTop + (below.getBoundingClientRect().top - scroll.getBoundingClientRect().top) / docZoom()
  if (room && to < 0) above.style.height = `${-to}px`
  if (room && to > 0) below.style.height = `${Math.max(0, to + scroll.clientHeight - listEnd)}px`
  scroll.scrollTop = to
}
