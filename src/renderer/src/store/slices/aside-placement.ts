// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PlacementMode } from '../../components/lib/placement/mode'
import type { AsideState } from '../types'
import type { Slice, StoreGet, StoreSet } from './kit'
import { floatedFacet, reviewDockShown } from '../dock-visibility'
import { putFloatAway } from '../side-slot'
import { patchPanel } from '../aside-asks'
import { asideAt, asideOpen } from '../aside-selectors'
import { usage } from '../../usage'

const STORAGE_KEY = 'aside-placement'

export type AsidePlacement = Extract<PlacementMode, 'popover' | 'float' | 'dock'>

export const ASIDE_MODES: AsidePlacement[] = ['popover', 'float', 'dock']

function readAsidePlacement(): AsidePlacement {
  try {
    const p = localStorage.getItem(STORAGE_KEY)
    return p === 'float' || p === 'dock' ? p : 'popover'
  } catch {
    return 'popover'
  }
}
function saveAsidePlacement(p: AsidePlacement): void {
  try {
    localStorage.setItem(STORAGE_KEY, p)
  } catch {
  }
}

export interface AsidePlacementSlice {
  asidePlacement: AsidePlacement
  setAsidePlacement(p: AsidePlacement): void
  toggleAsides(): void
}

function setActiveAt(set: StoreSet, get: StoreGet, at: AsideState['at']): void {
  const id = get().activeId
  if (id) patchPanel(set, id, () => ({ at }))
}

const docked = (get: StoreGet): boolean => {
  const s = get()
  return s.panelFacet === 'asides' && !s.dockCollapsed && !reviewDockShown(s)
}

function countOpening(get: StoreGet): void {
  if (!asideOpen(get()) && (get().sideHidden || !docked(get))) usage.count('panel.opened', { panel: 'side-chat' })
}

export function showAsides(get: StoreGet): Partial<AsideState> {
  countOpening(get)
  const { asidePlacement } = get()
  if (asideOpen(get())) return {}
  if (asidePlacement !== 'dock' && !docked(get)) return { at: asidePlacement }
  get().revealFacet('asides')
  return {}
}

export const createAsidePlacementSlice: Slice<AsidePlacementSlice> = (set, get) => ({
  asidePlacement: readAsidePlacement(),

  setAsidePlacement: (p) => {
    const from = asideAt(get()) ?? (docked(get) ? 'dock' : null)
    if (p === (from ?? get().asidePlacement)) return
    saveAsidePlacement(p)
    set({ asidePlacement: p })
    if (p === 'dock') {
      setActiveAt(set, get, null)
      return get().revealFacet('asides')
    }
    if (from === 'dock') get().toggleDockCollapsed()
    if (from) setActiveAt(set, get, p)
  },

  toggleAsides: () => {
    countOpening(get)
    const s = get()
    if (asideOpen(s)) return setActiveAt(set, get, null)
    if (s.asidePlacement === 'dock' || docked(get)) return s.showFacet('asides')
    const floated = floatedFacet(s)
    if (s.asidePlacement === 'float' && floated) putFloatAway(s, floated)
    setActiveAt(set, get, s.asidePlacement)
  }
})
