// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CommandShell } from '@shared/protocol'
import { readsAsInBash } from './command-shell'
import { isPlainLine, replaceWords, unquote } from './shell-words'

interface Program {
  subs?: ReadonlySet<string>
  onlyFlags?: ReadonlySet<string>
  runStartsAnyBin?: true
  neverLong?: readonly string[]
  neverShort?: (sub: string) => string | undefined
  opensFiles?: (sub: string) => boolean
}

const words = (text: string): string[] => text.split(/\s+/)
const set = (text: string): ReadonlySet<string> => new Set(words(text))

const GIT = `add blame branch checkout cherry-pick commit describe diff fetch grep log ls-files ls-remote merge mv pull push
  rebase reflog reset restore rev-list rev-parse revert show stash status switch tag`
const GIT_LETTERS = new Map([['grep', 'O'], ['rebase', 'sx'], ['merge', 's'], ['pull', 's'], ['fetch', 'm']])
const SCRIPT_FLAGS = `--fix --run --watch --coverage --check --silent --quiet --verbose --if-present --workspace --workspaces
  --json --depth --access --tag -v -q`
const CARGO_FLAGS = `--release --all --workspace --package --all-targets --all-features --lib --bins --tests --locked --offline
  --no-run --nocapture --check --fix --quiet --verbose -p -v -q -D`
const SCRIPTS = 'test build lint typecheck format check'

const always = (): boolean => true

const PROGRAMS: ReadonlyMap<string, Program> = new Map<string, Program>([
  ...words('cat head tail wc ls stat du which echo touch mkdir').map((name): [string, Program] => [name, { opensFiles: always }]),
  ['grep', { neverLong: ['config', 'save-config', 'filter', 'pager', 'view'], opensFiles: always }],
  ['rg', { neverLong: ['pre', 'hostname-bin', 'search-zip'], neverShort: () => 'z', opensFiles: always }],
  [
    'git',
    {
      subs: set(GIT),
      neverLong: words('upload-pack receive-pack exec output ext-diff open-files-in-pager strategy repo multiple no-index'),
      neverShort: (sub) => GIT_LETTERS.get(sub),
      opensFiles: (sub) => sub === 'diff'
    }
  ],
  ['npm', { subs: set('test run run-script ls list outdated view publish'), onlyFlags: set(SCRIPT_FLAGS) }],
  ['pnpm', { subs: set(`${SCRIPTS} run ls list outdated why`), onlyFlags: set(SCRIPT_FLAGS) }],
  ['yarn', { subs: set(`${SCRIPTS} run list outdated why`), onlyFlags: set(SCRIPT_FLAGS), runStartsAnyBin: true }],
  ['bun', { subs: set('run'), onlyFlags: set(SCRIPT_FLAGS), runStartsAnyBin: true }],
  ['cargo', { subs: set('build check test clippy fmt doc tree'), onlyFlags: set(CARGO_FLAGS) }],
  ['go', { subs: set('build test vet fmt list'), onlyFlags: set('-v -race -short -cover -json -run -bench -count -timeout') }],
  ['docker', { subs: set('ps images logs inspect') }]
])

const RUN_SUBS = set('run run-script')
const SCRIPT_NAME = /^\w[\w:-]*$/
const REMOTE_SUBS = set('push fetch pull ls-remote')
const NO_VALUE = set(`-- --set-upstream --tags --no-tags --follow-tags --all --prune --dry-run --verbose --quiet --rebase --no-rebase
  --ff --ff-only --no-ff --no-edit --no-verify --autostash --heads --atomic --porcelain --progress --unshallow --squash`)
const NO_VALUE_LETTERS = /^-[unvqpta46]+$/
const REMOTE_NAME = /^[A-Za-z0-9][\w.-]*$/

const PLAIN_WORD = /^[\w./@:+-]+$/
const LEAVES_FOLDER = /^(?:[\\/]|[A-Za-z]:)|:\/|(?:^|[\\/])\.\.(?:[\\/]|$)/

function plainWords(line: string): string[] | undefined {
  const found: string[] = []
  const rest = isPlainLine(line) ? replaceWords(line, (word) => (found.push(unquote(word)), '')) : line
  return rest.trim() ? undefined : found
}

function namesOutside(word: string): boolean {
  if (word.startsWith('--')) return LEAVES_FOLDER.test(word.slice(word.indexOf('=') + 1))
  return LEAVES_FOLDER.test(word.startsWith('-') ? word.slice(word.search(/[\\/.]/)) : word)
}

const isCutShort = (typed: string, option: string): boolean => typed !== '' && option.startsWith(typed)

function doesMore({ onlyFlags, neverLong = [], neverShort, opensFiles }: Program, sub: string, word: string): boolean {
  const name = word.split('=')[0]!
  if (onlyFlags) return word.startsWith('-') ? word !== '--' && (!onlyFlags.has(name) || LEAVES_FOLDER.test(word.slice(name.length + 1))) : word.includes('=') || LEAVES_FOLDER.test(word)
  if (word.startsWith('---') || (opensFiles?.(sub) && namesOutside(word))) return true
  if (word.startsWith('--')) return neverLong.some((option) => isCutShort(name.slice(2), option))
  return word.startsWith('-') && [...(neverShort?.(sub) ?? '')].some((letter) => word.includes(letter))
}

function remoteOf(rest: string[]): string | undefined {
  const at = rest.findIndex((word) => !word.startsWith('-'))
  if (at < 0) return 'origin'
  const clear = rest.slice(0, at).every((flag) => flag.includes('=') || NO_VALUE.has(flag) || NO_VALUE_LETTERS.test(flag))
  return clear && REMOTE_NAME.test(rest[at]!) ? rest[at] : undefined
}

function scriptOf({ runStartsAnyBin }: Program, name: string, rest: string[]): string | undefined {
  if (!SCRIPT_NAME.test(name)) return undefined
  return runStartsAnyBin && rest.slice(1).some((word) => !word.startsWith('-')) ? undefined : name
}

function coverOf(line: string): { prefix: string; remote?: string } | undefined {
  const [prog = '', sub = '', third = ''] = line.split(/\s+/)
  const program = PROGRAMS.get(prog)
  if (!program || !PLAIN_WORD.test(sub) || sub.startsWith('-') || program.subs?.has(sub) === false) return undefined
  const rest = plainWords(line)?.slice(2)
  if (!rest || rest.some((word) => doesMore(program, sub, word))) return undefined
  const prefix = `${prog} ${sub}`
  if (program.onlyFlags && RUN_SUBS.has(sub)) {
    const script = scriptOf(program, third, rest)
    return script === undefined ? undefined : { prefix: `${prefix} ${script}` }
  }
  if (prog !== 'git' || !REMOTE_SUBS.has(sub)) return { prefix }
  const remote = remoteOf(rest)
  return remote === undefined ? undefined : { prefix, remote }
}

function coverIn(shell: CommandShell | undefined, line: string): ReturnType<typeof coverOf> {
  const [program = ''] = line.split(/\s/, 1)
  if (shell && !(PROGRAMS.get(program)?.subs && readsAsInBash(line, shell))) return undefined
  return coverOf(line)
}

export const commandPrefix = (command: string, shell?: CommandShell): string | undefined => coverIn(shell, command.trim())?.prefix

export function commandKey(command: string, shell?: CommandShell): string {
  const line = command.trim()
  const cover = coverIn(shell, line)
  if (!cover) return `exact:${line}`
  return `prefix:${cover.prefix}${cover.remote ? ` → ${cover.remote}` : ''}`
}
