// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { McpServerStatus } from '@shared/protocol'

const ENGINE_CALLS_PROGRAM_STDIO = /(_spawn |PATH: )(['"])stdio\2/
const ONLY_CLOSED = 'Connection closed'

export function namingProgram(s: McpServerStatus): McpServerStatus {
  const program = s.config?.command
  if (!s.error || !program) return s
  if (s.error === ONLY_CLOSED) return { ...s, error: `${ONLY_CLOSED}: ${program}` }
  return { ...s, error: s.error.replace(ENGINE_CALLS_PROGRAM_STDIO, (_, before: string, quote: string) => before + quote + program + quote) }
}
