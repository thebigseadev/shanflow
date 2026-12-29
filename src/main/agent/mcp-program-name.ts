// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpServerStatus } from '@shared/protocol'

const ENGINE_CALLS_PROGRAM_STDIO = /(_spawn |PATH: )(['"])stdio\2/

export function namingProgram(s: McpServerStatus): McpServerStatus {
  const program = s.config?.command
  if (!s.error || !program) return s
  return { ...s, error: s.error.replace(ENGINE_CALLS_PROGRAM_STDIO, (_, before: string, quote: string) => before + quote + program + quote) }
}
