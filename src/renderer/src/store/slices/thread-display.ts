// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionEngineIcons, StatusMark, ThinkingDisplay, WorkedSections } from '@shared/protocol'
import type { Slice } from './kit'
import { bestEffort } from '../best-effort'

const api = window.api

export interface ThreadDisplaySlice {
  thinkingDisplay: ThinkingDisplay
  thinkingClaims: Record<string, boolean>
  thinkingAlone: Record<string, boolean>
  workedSections: WorkedSections
  statusMark: StatusMark
  sessionEngineIcons: SessionEngineIcons
  revealOpenedSession: boolean
  showOutsideWorktrees: boolean
  setThinkingDisplay(v: ThinkingDisplay): void
  setThinkingClaim(itemId: string, open: boolean, alone: boolean): void
  setWorkedSections(v: WorkedSections): void
  setStatusMark(v: StatusMark): void
  setSessionEngineIcons(v: SessionEngineIcons): void
  setRevealOpenedSession(on: boolean): void
  setShowOutsideWorktrees(on: boolean): void
}

export const createThreadDisplaySlice: Slice<ThreadDisplaySlice> = (set) => ({
  thinkingDisplay: 'hidden',
  thinkingClaims: {},
  thinkingAlone: {},
  workedSections: 'collapsed',
  statusMark: 'animated',
  sessionEngineIcons: 'always',
  revealOpenedSession: true,
  showOutsideWorktrees: false,
  setThinkingDisplay: (thinkingDisplay) => {
    set({ thinkingDisplay })
    bestEffort(api.saveSettings({ thinkingDisplay }), 'saveSettings')
  },
  setThinkingClaim: (itemId, open, alone) => {
    set((s) => ({
      thinkingClaims: { ...s.thinkingClaims, [itemId]: open },
      thinkingAlone: { ...s.thinkingAlone, [itemId]: open && alone }
    }))
  },
  setWorkedSections: (workedSections) => {
    set({ workedSections })
    bestEffort(api.saveSettings({ workedSections }), 'saveSettings')
  },
  setStatusMark: (statusMark) => {
    set({ statusMark })
    bestEffort(api.saveSettings({ statusMark }), 'saveSettings')
  },
  setSessionEngineIcons: (sessionEngineIcons) => {
    set({ sessionEngineIcons })
    bestEffort(api.saveSettings({ sessionEngineIcons }), 'saveSettings')
  },
  setRevealOpenedSession: (revealOpenedSession) => {
    set({ revealOpenedSession })
    bestEffort(api.saveSettings({ revealOpenedSession }), 'saveSettings')
  },
  setShowOutsideWorktrees: (showOutsideWorktrees) => {
    set({ showOutsideWorktrees })
    bestEffort(api.saveSettings({ showOutsideWorktrees }), 'saveSettings')
  }
})
