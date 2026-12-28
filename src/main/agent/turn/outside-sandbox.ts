// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isShellTool } from '@shared/tool-kind'
import { readSandboxSources } from '../settings-sources'

const FLAG = 'dangerouslyDisableSandbox'

export async function leavesSandbox(cwd: string, toolName: string, input: Record<string, unknown>): Promise<true | undefined> {
  if (!isShellTool(toolName) || input[FLAG] !== true) return undefined
  const { effective } = await readSandboxSources(cwd)
  return effective?.enabled && effective.allowUnsandboxedCommands !== false ? true : undefined
}

export const reasonToShow = (reason: string | undefined): string | undefined => (reason === FLAG ? undefined : reason)
