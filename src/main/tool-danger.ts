// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'node:os'
import type { CommandShell, DangerKind } from '@shared/protocol'
import { SHELL_TOOLS } from '@shared/tool-kind'
import { readings, shellOf, singleQuotesHold } from './command-shell'
import { replaceWords, unquote } from './shell-words'
import { withoutStoredMessages } from './stored-message'

const TYPED = String.raw`write_stdin --session-id \d+ `
const SHELL_OPT = String.raw`\s+(?:[-+](?=[a-zA-Z]*[oO])[a-zA-Z]+\s+\w+(?=\s)|--(?:rcfile|init-file)\s+\S+(?=\s)|[-+][\w-]*(?=\s))`
const RUNS = String.raw`(?:sh|bash|zsh)(?=(?:${SHELL_OPT}){0,20}?\s+-[a-zA-Z]*c)(?:${SHELL_OPT}){1,20}\s+`
const START = String.raw`(?:^|[;&|({\x00-\x08\n-\x1f\`]|\$\(|(?:(?<![\w.-])${RUNS}|^${TYPED})["']?)\s*`
const OPTS = String.raw`(?:\s+-\S+(?:\s+[^-\s;&|]\S*)?)*`
const POWERSHELL = String.raw`(?:[pP]ower[sS]hell|pwsh)(?:\.exe)?`
const PREFIX = 'sudo|doas|env|nohup|time|nice|exec|command|xargs|if|then|else|elif|do|while|until|!'
const LEAD_WORD = String.raw`(?:${PREFIX}|timeout|ssh|eval|\S*?${POWERSHELL}["']?)\s`
const SAVED_IN = String.raw`\$\w[\w:]*\s*\+?=`
const optsBut = (notValue: string): string => String.raw`(?:\s+-\S+(?:\s+(?!${notValue})[^-\s;&|]\S*)?)*`
const LEAD_OPTS = optsBut(String.raw`${LEAD_WORD}|\w+=\S*\s+(?!-)|${SAVED_IN}`)
const HOST = String.raw`${optsBut(LEAD_WORD)}\s+(?!${LEAD_WORD}|\w+=)[^-\s]\S*`
const FOLDER = String.raw`(?:["'][^"'\n;&|]{0,300}[\\/]|[^\s"';&|]{0,300}[\\/])?`
const WINDOWS_SHELL = String.raw`${FOLDER}(?:${POWERSHELL}["']?${LEAD_OPTS}|cmd(?:\.exe)?["']?(?:\s+//?\w\S*){1,9})\s+["']?`
const LEAD = String.raw`(?:${WINDOWS_SHELL}|\w+=\S*\s+|${SAVED_IN}\s*|(?:${PREFIX})${LEAD_OPTS}\s+|(?:timeout|ssh)${HOST}\s+["']?|eval\s+["']?)*`
const END = String.raw`(?=\s|$|[;&|)\`"'])`
const REST = String.raw`[^;&|\n]*`
const GIT = String.raw`(?:\s+(?:-[Cc]\s+\S+|--\S+))*\s+`
const PIPE = String.raw`[^;&\n]*?(?<!\|)\|(?!\|)\s*`

const at = (words: string, after = ''): RegExp => new RegExp(`${START}${LEAD}\\\\?(?:[^\\s;&|({\`]*/)?(?:${words})(?:\\.exe)?${END}${after}`)

interface Rule {
  pattern: RegExp
  needsOneOf: string[]
}

const LEADING_LITERAL = /^(?:[\w-](?![?*{]))*/
const leadingLiterals = (alternatives: string): string[] => alternatives.split('|').map((one) => LEADING_LITERAL.exec(one)![0].toLowerCase())

const program = (words: string, after = '', needsOneOf = words): Rule => ({ pattern: at(words, after), needsOneOf: leadingLiterals(needsOneOf) })
const powershell = (written: string, needsOneOf: string): Rule => ({
  pattern: new RegExp(`${START}(?:\\.\\s+)?${LEAD}${written}`, 'i'),
  needsOneOf: leadingLiterals(needsOneOf)
})
const windows = (words: string, after = '', needsOneOf = words): Rule => powershell(`${FOLDER}(?:${words})(?:\\.exe)?${END}${after}`, needsOneOf)

const DOWNLOAD_CMDLETS = 'invoke-webrequest|invoke-restmethod|iwr|irm'
const FETCHES = [program('curl|wget'), windows(DOWNLOAD_CMDLETS)]
const WINDOWS_DELETE = windows(`remove-item${process.platform === 'win32' ? '|rm|rmdir|ri|rd|del|erase' : ''}`)
const DOWNLOADS = String.raw`\b(?:curl|wget|${DOWNLOAD_CMDLETS}|downloadstring)\b`
const TEXT_RUNNERS = 'iex|invoke-expression'
const RUNNERS = `${TEXT_RUNNERS}|powershell|pwsh`
const RUNS_TEXT = String.raw`(?:${TEXT_RUNNERS})(?=[\s("']|$)`
const TO_RUNNER = String.raw`(?<!\|)\|\s*(?:(?:(?:%|foreach(?:-object)?)\s*\{\s*)?(?:${TEXT_RUNNERS})(?=[\s("';&|)}]|$)|&?\s*${FOLDER}${POWERSHELL}${END})`

const DISCARDS = String.raw`(?:reset\b${REST}\s--hard\b|clean\b${REST}\s(?:-[a-zA-Z]*f|--force\b)|checkout\b(?:${REST}\s--(?=\s|$)|\s+\.(?=\s|$))|restore\b(?!${REST}\s(?:--staged|-S)\b)|restore\b${REST}\s(?:--worktree|-W)\b)`
const FORCE_PUSH = String.raw`push\b${REST}\s(?:--force(?:-with-lease|-if-includes)?\b|--mirror\b|--delete\b|-[a-zA-Z]*[fd]|\+\S|:\S)`
const METHOD = String.raw`(?:-X\s*|--request[=\s]\s*|--method[=\s]\s*)['"]?(?:POST|PUT|DELETE|PATCH|post|put|delete|patch)\b`
const BODY = String.raw`(?:-d|--data\S*|-F|--form|-T|--upload-file|--post-data|--post-file)\b`

const SEP = String.raw`[\\/]`
const WINDOWS_HOME = String.raw`\$\{?env:USERPROFILE\}?|%USERPROFILE%|\w:${SEP}[Uu]sers${SEP}[^\\/"';&|\n]{1,80}`
const HOME = String.raw`(?:~|\$\{?HOME\}?|${WINDOWS_HOME}|(?:/\w|\w:)?/(?:Users|home)/[^/\s]+|/root)["']?`
const NOT_PRIVATE = String.raw`known_hosts|authorized_keys|allowed_signers|config\b|[^\s"']*\.pub(?:,|${END})`
const NOT_READ = String.raw`(?<!(?:(?<![\w.])(?:ssh|scp)(?=\s)[^;&|\n]*\s-i|>)\s{0,3}["']?)`
const KEY_FOLDERS = 'ssh|aws'
const SECRET = String.raw`(?<=[\s"'<,])(?=${HOME}${SEP}\.)${NOT_READ}${HOME}${SEP}(?:\.ssh(?:${SEP}(?!${NOT_PRIVATE})|${END})|\.aws(?:${SEP}(?:credentials|\*)|${SEP}?${END}))`
const PATTERN_ARG = String.raw`(?:[ \t]+-\S+(?:[ \t]+[^-\s;&|]\S*)?)*[ \t]+(?:'[^']*'|"[^"]*"|[^-\s"']\S*)`
const COPIED_TO = String.raw`[^\s;&|)]*[ \t]+(?!\d?>|#|-(?:[Ff]orce|[Rr]ecurse|[Vv]erbose|[Cc]onfirm)\b)[^\s;&|]`
const EXTRACTS = String.raw`\s+-?\w*x|${REST}\s(?:-\w*x|--extract\b)`

const ARGS = String.raw`(?:[^;&|\n@"']|"[^"\n]{0,500}"|'[^'\n]{0,500}'|@\{[^}]{0,500}\}|@(?!\{)){0,2000}?`
const VALUE = String.raw`(?:"[^"\n]{0,500}"|'[^'\n]{0,500}'|[^-\s"';&|]\S{0,500})`
const FROM = String.raw`${ARGS}\s-(?:path|literalpath|lp)[\s:]\s*["']?${SECRET}`
const SEARCHED = String.raw`(?:${FROM}|(?:\s+-\w+(?:\s+${VALUE})?){0,9}\s+${VALUE}${ARGS}["']?${SECRET})`
const WITH_VALUE = String.raw`(?:dest|filter|include|exclude|credential|t\b)`
const COPIED = String.raw`(?:${FROM}|(?:\s+-(?:${WITH_VALUE}\w*[\s:]\s*${VALUE}|(?!${WITH_VALUE})\w+)){0,9}\s+["']?${SECRET})`
const SENDS = String.raw`\s-(?:(?:custom)?method[\s:]\s*["']?(?:post|put|delete|patch)|body|infile|form)\b`

const SECRET_PATH = new RegExp(SECRET)

export function isSecretPath(path: string, home = homedir()): boolean {
  const [at, root] = [path, home].map((p) => p.replaceAll('\\', '/')) as [string, string]
  return SECRET_PATH.test(`"${at.startsWith(`${root}/`) ? `~${at.slice(root.length)}` : at}"`)
}

export const SHELL_RULES: ReadonlyArray<readonly [Rule, DangerKind]> = [
  [program(String.raw`dd|mkfs(?:\.\w+)?`), 'overwrites-disk'],
  [program('curl|wget', `${PIPE}${LEAD}(?:\\S*/)?(?:sh|bash|zsh)${END}`), 'runs-downloaded-code'],
  [powershell(String.raw`(?:${FOLDER}${DOWNLOADS}|new-object\s|\[(?:system\.)?net\.webclient\])[^;&\n]{1,500}?${TO_RUNNER}`, RUNNERS), 'runs-downloaded-code'],
  [powershell(String.raw`(?:${RUNS_TEXT}|\[scriptblock\]::create\s*\()[^\n]{1,300}?${DOWNLOADS}`, `${TEXT_RUNNERS}|scriptblock`), 'runs-downloaded-code'],
  [powershell(String.raw`(\$\w+)\s*=[^;\n]{0,300}?${DOWNLOADS}[^]{1,500}?(?:${RUNS_TEXT}[\s("']*\1\b|\1\b[^;&|\n]{0,60}${TO_RUNNER})`, RUNNERS), 'runs-downloaded-code'],
  [windows('format-volume|clear-disk|initialize-disk|remove-partition'), 'overwrites-disk'],
  [windows('diskpart', String.raw`[^;&|\n]{0,300}?\s//?s\b`), 'overwrites-disk'],
  [windows(String.raw`format(?:\.com)?`, String.raw`[^;&|\n]{0,300}?\s["']?[a-z]:(?:/[a-z]\b|${END})`), 'overwrites-disk'],
  [program('rm|rmdir'), 'deletes-files'],
  [WINDOWS_DELETE, 'deletes-files'],
  [powershell(String.raw`\[(?:system\.)?io\.(?:file|directory)\]::delete\s*\(`, 'delete'), 'deletes-files'],
  [program('find', String.raw`${REST}\s(?:-delete\b|-exec(?:dir)?\s+(?:\S*/)?rm\b)`), 'deletes-files'],
  [program('git', String.raw`${GIT}rm\b`), 'deletes-files'],
  [program('git', `${GIT}${DISCARDS}`, 'reset|clean|checkout|restore'), 'discards-work'],
  [program('git', `${GIT}${FORCE_PUSH}`, 'push'), 'rewrites-history'],
  [program('npm', String.raw`\s+publish\b`), 'publishes-package'],
  [program('curl|wget', String.raw`${REST}\s${METHOD}`), 'changes-server-data'],
  [program('curl|wget', String.raw`${REST}\s${BODY}`), 'changes-server-data'],
  [windows(`${DOWNLOAD_CMDLETS}|curl|wget`, `${ARGS}${SENDS}`), 'changes-server-data'],
  [program('kill'), 'stops-processes'],
  [windows('stop-process|spps|taskkill'), 'stops-processes'],
  [program('chmod', String.raw`${REST}\s(?:-[a-zA-Z]*R[a-zA-Z]*|--recursive)\b`), 'changes-permissions'],
  [windows('icacls', String.raw`${ARGS}\s//?t${END}`), 'changes-permissions'],
  [windows('takeown', String.raw`${ARGS}\s//?r${END}`), 'changes-permissions'],
  [program('sudo|doas'), process.platform === 'win32' ? 'runs-as-admin' : 'runs-as-root'],
  [windows('runas'), 'runs-as-admin'],
  [windows('start-process|saps|start', String.raw`${ARGS}\s-verb[\s:]\s*["']?runas\b`, 'runas'), 'runs-as-admin'],
  [program('security', String.raw`${OPTS}\s+(?:find-(?:generic|internet)-password|dump-keychain)\b`), 'reads-secrets'],
  [program('cat|bat|less|more|head|tail|strings|base64|xxd|pbcopy|nc|zip', `${REST}${SECRET}`, KEY_FOLDERS), 'reads-secrets'],
  [program('tar', `(?!${EXTRACTS})${REST}${SECRET}`, KEY_FOLDERS), 'reads-secrets'],
  [program('grep|rg|sed|awk', `${PATTERN_ARG}${REST}${SECRET}`, KEY_FOLDERS), 'reads-secrets'],
  [program('cp|scp|rsync', `${REST}${SECRET}${COPIED_TO}`, KEY_FOLDERS), 'reads-secrets'],
  [windows('get-content|gc|cat|type|more', `${ARGS}["']?${SECRET}`, KEY_FOLDERS), 'reads-secrets'],
  [windows('select-string|sls', SEARCHED, KEY_FOLDERS), 'reads-secrets'],
  [windows('copy-item|cpi|copy|cp', COPIED, KEY_FOLDERS), 'reads-secrets'],
  ...FETCHES.map((rule) => [rule, 'egress'] as const)
]

const flatten = (command: string): string => command.replace(/\\\r?\n/g, ' ')

export const shellCommand = { at, flatten, opts: OPTS, rest: REST, gitOpts: GIT }

const PLAIN_WORD = /^[\w./+~:=@%-]+$/
const PATH_WITH_SPACES = /^\/[\w./+@ -]+$/
const SHELL_NAME = /(?:^|\/)(?:sh|bash|zsh)$/
const TAKES_NEXT = /^(?:[-+](?=[a-zA-Z]*[oO])[a-zA-Z]+|--(?:rcfile|init-file))$/
const ONE_NAME = /^[^\s+-]\S*$/

function asWrittenUnquotedAndHandedOn(command: string): string[] {
  const handed: string[] = []
  let [last, inShell, runsNext] = ['', false, false]
  const plain = replaceWords(command, (word) => {
    const value = unquote(word)
    if (inShell && /^[-+]/.test(value)) runsNext ||= /^-[a-zA-Z]*c/.test(value)
    else if (!(inShell && TAKES_NEXT.test(last) && ONE_NAME.test(value))) {
      if (runsNext || last === 'eval') handed.push(value)
      ;[inShell, runsNext] = [SHELL_NAME.test(value), false]
    }
    last = value
    if (PATH_WITH_SPACES.test(value)) return value.replaceAll(' ', '_')
    return PLAIN_WORD.test(value) ? value : word
  })
  return [...new Set([command, plain, ...handed.flatMap(asWrittenUnquotedAndHandedOn)])]
}

let latest = { command: '', texts: [{ text: '', lower: '' }] }

function textsOf(command: string): typeof latest.texts {
  if (latest.command !== command) {
    latest = { command, texts: asWrittenUnquotedAndHandedOn(flatten(command)).map((text) => ({ text, lower: text.toLowerCase() })) }
  }
  return latest.texts
}

const matching = (command: string): (([rule]: readonly [Rule, DangerKind]) => boolean) => {
  const texts = textsOf(command)
  return ([{ pattern, needsOneOf }]) =>
    texts.some(({ text, lower }) => needsOneOf.some((word) => lower.includes(word)) && pattern.test(text))
}

function dangersIn(texts: string[]): DangerKind[] {
  const tests = texts.map(matching)
  return SHELL_RULES.filter((rule) => tests.some((test) => test(rule))).map(([, kind]) => kind)
}

export function everyShellDanger(command: string, shell?: CommandShell): DangerKind[] {
  const keepsMessages = !singleQuotesHold(shell) && command.includes("'")
  const texts = readings(command, shell)
  return dangersIn(keepsMessages ? texts : texts.map(withoutStoredMessages))
}

export const shellDanger = (command: string, shell?: CommandShell): DangerKind | undefined =>
  dangersIn(readings(command, shell)).length ? everyShellDanger(command, shell)[0] : undefined

const RUNS_COMMANDS = new Set([...SHELL_TOOLS, 'Monitor'])

const commandOf = (input: Record<string, unknown>): string => (typeof input.command === 'string' ? input.command : '')

const DESIGN_WRITES: ReadonlySet<unknown> = new Set(['write_files', 'delete_files', 'create_project'])

export function toolDanger(toolName: string, input: Record<string, unknown>): DangerKind | undefined {
  if (RUNS_COMMANDS.has(toolName)) return shellDanger(commandOf(input), shellOf(toolName))
  switch (toolName) {
    case 'WebFetch':
    case 'WebSearch':
      return 'egress'
    case 'RemoteTrigger':
      return input.action === 'run' || input.action === 'create' ? 'runs-remote-trigger' : undefined
    case 'DesignSync':
      return DESIGN_WRITES.has(input.method) ? 'changes-design-project' : undefined
    default:
      return undefined
  }
}

export const needsConfirm = (danger: DangerKind | undefined): boolean => danger !== undefined && danger !== 'egress'

export const isDestructive = (toolName: string, input: Record<string, unknown>): boolean =>
  needsConfirm(toolDanger(toolName, input))

const EGRESS_TOOLS = new Set(['WebFetch', 'WebSearch', 'PushNotification', 'RemoteTrigger', 'DesignSync'])

export const isShellEgress = (command: string, shell?: CommandShell): boolean =>
  readings(command, shell).map(matching).some((test) => FETCHES.some((rule) => test([rule, 'egress'])))

export function isEgress(toolName: string, input: Record<string, unknown>): boolean {
  if (EGRESS_TOOLS.has(toolName)) return true
  if (toolName === 'Artifact') return input.action !== 'list'
  return RUNS_COMMANDS.has(toolName) && isShellEgress(commandOf(input), shellOf(toolName))
}
