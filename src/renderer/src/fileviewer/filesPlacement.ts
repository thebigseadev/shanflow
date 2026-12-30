// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../store'
import type { PlacementMode } from '../components/lib/placement/mode'

export { FILES_RUNGS } from './filesRungs'

export function useFilesPlacement(): (m: PlacementMode) => void {
  const placeFiles = useStore((s) => s.placeFiles)
  const openFilesWindow = useStore((s) => s.openFilesWindow)
  return (m) => {
    if (m === 'window') openFilesWindow()
    else if (m !== 'popover' && m !== 'bottom') placeFiles(m)
  }
}
