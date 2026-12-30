// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface PtyProcess {
  write(data: string): void
  resize(cols: number, rows: number): void
  kill(): void
  pause(): void
  resume(): void
  busy(): boolean | undefined
  foregroundCommand(): Promise<string | undefined>
  onData(sink: (data: string) => void): void
  onExit(sink: (exitCode: number | null) => void): void
}

export interface PtyCommand {
  readonly file: string
  readonly args: readonly string[]
  readonly cwd?: string | undefined
  readonly env?: NodeJS.ProcessEnv | undefined
}

export type ClaudeTerminalRun = 'sign-in' | 'claude' | { mcp: 'login' | 'logout'; name: string; approved: boolean }

export interface SignInTerminal {
  shown(): string | null
  type(data: string): void
}

export interface Pty {
  readonly available: boolean
  spawn(opts: { cwd: string; cols: number; rows: number; command?: PtyCommand }): PtyProcess
}
