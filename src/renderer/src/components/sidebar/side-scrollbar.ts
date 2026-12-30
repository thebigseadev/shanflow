// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const IDLE_MS = 800
const TRACK_PX = 8

export function sideScrollbar(list: HTMLDivElement): () => void {
  const listening = new AbortController()
  const { signal } = listening
  let idle = 0
  let onTrack = false
  let dragging = false
  const wake = (): void => {
    list.dataset.bar = onTrack || dragging ? 'hot' : 'on'
    clearTimeout(idle)
    idle = window.setTimeout(() => {
      if (!onTrack && !dragging) delete list.dataset.bar
    }, IDLE_MS)
  }
  const point = (on: boolean): void => {
    if (on === onTrack) return
    onTrack = on
    wake()
  }
  const letGo = (): void => {
    if (!dragging) return
    dragging = false
    wake()
  }
  list.addEventListener('scroll', wake, { passive: true, signal })
  list.addEventListener('pointermove', (e) => point(e.clientX >= list.getBoundingClientRect().right - TRACK_PX), { signal })
  list.addEventListener('pointerleave', () => point(false), { signal })
  list.addEventListener('pointerdown', () => (dragging = onTrack), { signal })
  window.addEventListener('pointerup', letGo, { signal })
  window.addEventListener(
    'blur',
    () => {
      point(false)
      letGo()
    },
    { signal }
  )
  return () => {
    clearTimeout(idle)
    listening.abort()
  }
}
