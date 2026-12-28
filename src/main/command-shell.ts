// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CommandShell } from '@shared/protocol'
import { POWERSHELL_TOOL } from '@shared/tool-kind'

export const unknownShell = (): CommandShell | undefined => (process.platform === 'win32' ? 'windows' : undefined)

export const shellOf = (toolName: string | undefined, named?: CommandShell): CommandShell | undefined =>
  named ?? (toolName === POWERSHELL_TOOL ? 'powershell' : undefined)

const withPlainBackslashes = (command: string): string => command.replace(/\\(?=[\r\n`\u201c-\u201f])/g, '\\ ')

const withLinesJoined = (command: string): string => command.replace(/(?<!`)((?:``)*)`\r?\n/g, '$1 ')

export function readings(command: string, shell: CommandShell | undefined): string[] {
  if (!shell) return [command]
  const plain = withPlainBackslashes(command)
  return [...new Set([...(shell === 'windows' ? [command] : []), plain, withLinesJoined(plain)])]
}

export const singleQuotesHold = (shell: CommandShell | undefined): boolean => shell !== 'windows'

const ALIKE: Record<CommandShell, RegExp> = {
  powershell: /^(?!.*--%)(?:[^"',@]|(?<=\s)(?:"[^"']*"|'[^"']*')(?=\s|$))*$/,
  windows: /^(?:[^"',@%]|(?<=\s)"[^"'%]*"(?=\s|$))*$/
}

export const readsAsInBash = (line: string, shell: CommandShell): boolean => ALIKE[shell].test(line)
