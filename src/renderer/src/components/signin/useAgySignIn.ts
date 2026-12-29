// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { AGY_INSTALL_FAILED } from '@shared/protocol'
import { useStore } from '../../store'
import { sheetProjectId } from './useAgyTerminalRun'
import { useSheetSignIn, type SheetSignIn, type SheetSignInSpec, type SheetStep } from './useSheetTerminalRun'

export type AgyStep = SheetStep
export type AgySignIn = SheetSignIn

const state = () => useStore.getState().engineAuth.antigravity?.state
const probe = () => useStore.getState().loadEngineAuth('restart', 'antigravity')

const AGY: SheetSignInSpec = {
  way: 'agy-sign-in',
  start: (grid) => window.api.startAgySignInTerminal(grid, 'login', sheetProjectId()),
  install: { missing: () => state() === 'missing', found: () => probe().then(() => state() !== 'missing'), failed: AGY_INSTALL_FAILED },
  check: () => probe().then(() => state() === 'ready'),
  signedIn: () => state() === 'ready'
}

export function useAgySignIn(): AgySignIn {
  return useSheetSignIn(AGY)
}
