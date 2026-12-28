// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CommandShell } from '@shared/protocol'
import { unknownShell } from '../command-shell'
import type { CommandAction } from './server/protocol/v2/CommandAction'

const WRAPPED = /^((?:'[^']*'|"(?:[^"\\]|\\.)*"|\\.|[^\s'"\\])+)\s+(?:-l?c|(?:-[nN]o\w+\s+)*-[cC]ommand)\s+(.+)$/s
const SHELL_NAME = /(?:^|\/)(?:bash|zsh|sh)$|(?:^|[\\/])(?:powershell|pwsh)(?:\.exe)?$/i
const SYSTEM_SHELL = /^(?:(?:\/usr(?:\/local)?|\/opt\/homebrew)?\/bin\/)?(?:bash|zsh|sh)$/
const SYSTEM_POWERSHELL =
  /^(?:[a-z]:\\(?:windows\\\w+\\windowspowershell\\v1\.0|program files\\(?:powershell\\\d[\w.-]*|windowsapps\\microsoft\.powershell_[\w.-]+)|users\\[^\\]+\\appdata\\local\\microsoft\\windowsapps)\\)?(?:powershell|pwsh)(?:\.exe)?$/i
const POWERSHELL = /(?:powershell|pwsh)(?:\.exe)?$/i
const ONE_WORD = /^(?:'[^']*'|"(?:[^"\\]|\\.)*"|\\.|[^\s'"\\])+$/s
const WORD_PART = /'([^']*)'|"((?:[^"\\]|\\.)*)"|\\(.)|([^\s'"\\]+)/gs

function wordPart(m: RegExpMatchArray): string {
  if (m[2] !== undefined) return m[2].replace(/\\(["\\$`])/g, '$1')
  return m[1] ?? m[3] ?? m[4] ?? ''
}

const unquoted = (word: string): string => [...word.matchAll(WORD_PART)].map(wordPart).join('')

function shellCall(command: string): { shell: string; script: string; real: boolean } | undefined {
  const [, program = '', script = ''] = WRAPPED.exec(command.trim()) ?? []
  const shell = unquoted(program)
  if (!SHELL_NAME.test(shell)) return undefined
  return { shell, script, real: SYSTEM_SHELL.test(shell) || SYSTEM_POWERSHELL.test(shell) || shell === process.env.SHELL }
}

const opens = (call: ReturnType<typeof shellCall>): boolean => call?.real === true && ONE_WORD.test(call.script)

export function shellNamed(command: string): CommandShell | undefined {
  const call = shellCall(command)
  if (!call) return unknownShell()
  if (!POWERSHELL.test(call.shell)) return undefined
  return opens(call) ? 'powershell' : 'windows'
}

export function unwrapShell(command: string): string {
  const call = shellCall(command)
  return call && opens(call) ? unquoted(call.script) : command
}

export const actionsOf = (item: { command: string; commandActions: CommandAction[] }): CommandAction[] =>
  shellCall(item.command)?.real === false ? [] : item.commandActions
