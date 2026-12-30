// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { claudeKeySaved } from '../../store/sign-in-state'
import { sheetProjectId } from './useAgyTerminalRun'
import { useSheetSignIn, type SheetSignIn, type SheetSignInSpec, type SheetStep } from './useSheetTerminalRun'

export type PlanStep = SheetStep
export type PlanTerminal = SheetSignIn & { running: boolean }

const CLAUDE_CODE: SheetSignInSpec = {
  way: 'claude-code',
  start: (grid) => window.api.startClaudeSignInTerminal(grid, sheetProjectId()),
  check: () => useStore.getState().checkClaudeSignIn().then((signedIn) => signedIn === true),
  signedIn: () => useStore.getState().claudeSignedIn === true
}

const TO_PLAN: SheetSignInSpec = {
  ...CLAUDE_CODE,
  check: async (exitCode) => {
    if (exitCode !== 0 || !(await CLAUDE_CODE.check(exitCode))) return false
    useStore.getState().markClaudeSignedIn()
    return useStore.getState().dropClaudeKey()
  },
  signedIn: () => !claudeKeySaved(useStore.getState())
}

const RUNNING: ReadonlySet<PlanStep['at']> = new Set(['starting', 'signing-in'])

export function usePlanTerminal(toPlan = false): PlanTerminal {
  const run = useSheetSignIn(toPlan ? TO_PLAN : CLAUDE_CODE)
  return { ...run, running: RUNNING.has(run.step.at) }
}
