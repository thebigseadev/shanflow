// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PtyProcess } from '../ports'
import type { ScreenMirror } from './screen-mirror'
import type { ShellMarks } from './shell-marks'
import type { TerminalOutput } from './terminal-output'

export interface TerminalEntry {
  readonly pty: PtyProcess
  readonly out: TerminalOutput
  readonly screen: ScreenMirror
  readonly marks: ShellMarks
  readonly projectId: string
  readonly sessionId: string
  readonly cwd: string
  readonly worktree: string | undefined
  readonly openedByAgent: boolean
  name: string
  busy: boolean
  tracked: boolean
  typing: boolean
  keyedAt: number
  exit?: { code: number | null }
}

export interface CommandEnd {
  code: number | null
  closed: boolean
  text: () => string
}
