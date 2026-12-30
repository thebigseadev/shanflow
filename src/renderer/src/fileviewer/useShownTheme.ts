// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useSyncExternalStore } from 'react'

export type ShownTheme = 'light' | 'dark'

const shownTheme = (): ShownTheme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

function subscribe(onChange: () => void): () => void {
  const watch = new MutationObserver(onChange)
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => watch.disconnect()
}

export const useShownTheme = (): ShownTheme => useSyncExternalStore(subscribe, shownTheme, shownTheme)
