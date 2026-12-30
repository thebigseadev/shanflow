// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Slice } from './kit'
import { closePopover, openPopover } from '../popover'
import { railAway, sideOpen } from '../dock-visibility'

export interface RailSlice {
  railFolded: boolean
  railAuto: boolean
  railKept: boolean
  sideHidden: boolean
  setRailFolded(folded: boolean): void
  setRailAuto(auto: boolean): void
  keepRail(kept: boolean): void
  pressSideToggle(): void
  toggleSideHidden(): void
  showSide(): void
  keepAwake: Record<string, true>
  toggleKeepAwake(sessionId: string): void
}

function persistSide(sideHidden: boolean): { sideHidden: boolean } {
  localStorage.setItem('sideHidden', String(sideHidden))
  return { sideHidden }
}

export const createRailSlice: Slice<RailSlice> = (set, get) => ({
  railFolded: localStorage.getItem('railFolded') !== 'false',
  railAuto: localStorage.getItem('railAuto') !== 'false',
  railKept: false,
  sideHidden: localStorage.getItem('railAuto') === 'false' && localStorage.getItem('sideHidden') === 'true',
  setRailFolded: (railFolded) => {
    localStorage.setItem('railFolded', String(railFolded))
    set({ railFolded })
  },
  setRailAuto: (railAuto) => {
    localStorage.setItem('railAuto', String(railAuto))
    set({ railAuto, ...(railAuto && get().sideHidden ? persistSide(false) : {}) })
  },
  keepRail: (railKept) => set({ railKept }),
  pressSideToggle: () => {
    const s = get()
    if (!s.railAuto) return s.toggleSideHidden()
    const popover = openPopover(s)
    if (popover) closePopover(s, popover)
    const open = sideOpen(get())
    if (open) {
      set({ railKept: false })
      if (open === 'asides') s.toggleAsides()
      else if (open === 'messages') s.closeMessages()
      else s.dismissTool(open)
    } else if (!popover && railAway(s)) set({ railKept: !s.railKept })
  },
  toggleSideHidden: () => {
    const sideHidden = !get().sideHidden
    const focused = document.activeElement
    if (sideHidden && focused instanceof HTMLElement && focused.closest('.dock-right')) focused.blur()
    set(persistSide(sideHidden))
  },
  showSide: () => {
    if (get().sideHidden) set(persistSide(false))
  },
  keepAwake: {},
  toggleKeepAwake: (sessionId) => {
    const { [sessionId]: on, ...rest } = get().keepAwake
    set({ keepAwake: on ? rest : { ...rest, [sessionId]: true } })
  }
})
