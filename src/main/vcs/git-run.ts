// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'child_process'
import { existsSync, realpathSync } from 'fs'
import { dirname, join } from 'path'
import { promisify } from 'util'
import { GitElsewhereError } from '../platform/checkout-roots'
import { leadsAway } from '../platform/other-computer'
import { programPath } from '../platform/program-path'
import { assertGit } from './git-available'
import { checkPlaces, type AskGit } from './git-places'

const exec = promisify(execFile)
const MAX_BUFFER = 64 * 1024 * 1024
const MAX_CONFIG = 1024 * 1024
const NONE_FOUND = 1
const UNKNOWN_OPTION = 129

export interface GitOpts {
  env?: NodeJS.ProcessEnv | undefined
  timeout?: number
  input?: string
}

const set = (key: string, value: string): string[] => ['-c', `${key}=${value}`]
const ALWAYS = [...set('core.fsmonitor', ''), ...set('log.showSignature', 'false'), ...set('diff.submodule', 'short'), ...set('safe.bareRepository', 'explicit')]
const NO_HOOKS = set('core.hooksPath', '/dev/null')
const NO_FETCH = { GIT_ALLOW_PROTOCOL: 'none' }
const READS = new Set('branch cat-file check-ignore check-ref-format config diff for-each-ref log ls-files merge-base remote rev-list rev-parse show status symbolic-ref'.split(' '))
const FLAGS: Record<string, string[]> = {
  status: ['--ignore-submodules=dirty'],
  diff: ['--ignore-submodules=dirty', '--no-ext-diff', '--no-textconv']
}
const GOES_INSIDE = new Set(['status', 'diff', '--others'])
const FILTER = /^filter\..*\.(?:clean|smudge|process|required)$/
const LFS_RUNS = /^lfs\.extension\./i
const LFS: Record<string, string[]> = {
  'filter.lfs.clean': ['git-lfs clean -- %f'],
  'filter.lfs.smudge': ['git-lfs smudge -- %f', 'git-lfs smudge --skip -- %f'],
  'filter.lfs.process': ['git-lfs filter-process', 'git-lfs filter-process --skip'],
  'filter.lfs.required': ['true']
}
const REPO_SCOPES = new Set(['local', 'worktree'])

function inBareRepo(cwd: string): boolean {
  let dir = cwd
  try {
    dir = realpathSync(cwd)
  } catch {
    return false
  }
  const has = (name: string): boolean => !leadsAway(join(dir, name), dir) && existsSync(join(dir, name))
  for (;;) {
    if (has('.git')) return false
    if (has('HEAD') && (has('objects') || has('commondir'))) return true
    if (dirname(dir) === dir) return false
    dir = dirname(dir)
  }
}

const asks = (env: NodeJS.ProcessEnv): AskGit => async (cwd, args, input = '') => {
  const running = exec(programPath('git', env), [...ALWAYS, ...NO_HOOKS, ...args], { cwd, env: { ...env, ...NO_FETCH }, windowsHide: true, maxBuffer: MAX_BUFFER })
  running.child.stdin?.on('error', () => {})
  running.child.stdin?.end(input)
  return (await running).stdout
}

export async function pointsToOtherComputer(cwd: string): Promise<boolean> {
  return process.platform === 'win32' && checkPlaces(cwd, true, asks(process.env)).then(() => false, () => true)
}

export async function gitElsewhere(cwd: string): Promise<boolean> {
  return process.platform === 'win32' && checkPlaces(cwd, true, asks(process.env)).then(() => false, (e: unknown) => e instanceof GitElsewhereError)
}

interface FilterSetting {
  scope: string
  key: string
  value: string
}

const withoutScopes = new Set<string>()

async function filterSettings(cwd: string, env: NodeJS.ProcessEnv): Promise<FilterSetting[]> {
  const list = async (...flags: string[]): Promise<string[]> => {
    const args = [...ALWAYS, 'config', ...flags, '-z', '--get-regexp', '^(filter|lfs)\\.']
    const { stdout } = await exec(programPath('git', env), args, { cwd, env, maxBuffer: MAX_CONFIG }).catch((e: { code?: unknown }) => {
      if (e.code === NONE_FOUND) return { stdout: '' }
      throw e
    })
    return stdout.split('\0').slice(0, -1)
  }
  const pair = (scope: string, text: string): FilterSetting => {
    const nl = text.indexOf('\n')
    return nl < 0 ? { scope, key: text, value: 'true' } : { scope, key: text.slice(0, nl), value: text.slice(nl + 1) }
  }
  const git = `${programPath('git', env)}\0${env.PATH}`
  try {
    if (!withoutScopes.has(git)) {
      const fields = await list('--show-scope')
      return fields.flatMap((text, i) => (i % 2 ? [pair(fields[i - 1]!, text)] : []))
    }
  } catch (e) {
    if ((e as { code?: unknown }).code === UNKNOWN_OPTION) withoutScopes.add(git)
  }
  return (await list()).map((text) => pair('local', text))
}

async function withoutProjectFilters(cwd: string, env: NodeJS.ProcessEnv): Promise<string[]> {
  const all = await filterSettings(cwd, env)
  const filters = all.filter((s) => FILTER.test(s.key))
  const lfsRunsMore = all.some((s) => REPO_SCOPES.has(s.scope) && LFS_RUNS.test(s.key))
  const off = filters.filter((s) => lfsRunsMore || (REPO_SCOPES.has(s.scope) && !LFS[s.key]?.includes(s.value)))
  return [...new Set(off.map((s) => s.key))].flatMap((key) => {
    if (key.includes('=')) throw new Error(`fatal: the filter name in ${key} can't be switched off`)
    const own = lfsRunsMore ? undefined : filters.findLast((s) => s.key === key && !REPO_SCOPES.has(s.scope))
    return set(key, own?.value ?? (key.endsWith('.required') ? 'false' : ''))
  })
}

function subcommandAt(args: string[]): number {
  let i = 0
  while (args[i]?.startsWith('-')) i += args[i] === '-c' || args[i] === '-C' ? 2 : 1
  return i
}

export async function gitCall(cwd: string, args: string[], env: NodeJS.ProcessEnv = process.env): Promise<{ file: string; args: string[]; env: NodeJS.ProcessEnv }> {
  assertGit()
  if (inBareRepo(cwd)) throw new Error('fatal: not a git repository')
  if (process.platform === 'win32') await checkPlaces(cwd, args.some((arg) => GOES_INSIDE.has(arg)), asks(env))
  const at = subcommandAt(args)
  const name = args[at] ?? ''
  const flags = FLAGS[name]
  const reads = READS.has(name) || args[at + 1] === 'list'
  const reading = reads ? [...NO_HOOKS, ...(flags ? await withoutProjectFilters(cwd, env) : [])] : []
  return { file: programPath('git', env), env: reads ? { ...env, ...NO_FETCH } : env, args: [...ALWAYS, ...reading, ...args.slice(0, at + 1), ...(flags ?? []), ...args.slice(at + 1)] }
}

async function run<T extends 'utf8' | 'buffer'>(cwd: string, given: string[], opts: GitOpts, encoding: T) {
  const { file, args, env } = await gitCall(cwd, given, { ...process.env, ...opts.env })
  const running = exec(file, args, { cwd, env, encoding, timeout: opts.timeout ?? 0, windowsHide: true, maxBuffer: MAX_BUFFER })
  running.child.stdin?.on('error', () => {})
  running.child.stdin?.end(opts.input ?? '')
  return (await running).stdout
}

export const runGit = async (cwd: string, args: string[], opts: GitOpts = {}): Promise<string> => String(await run(cwd, args, opts, 'utf8'))
export const runGitBytes = async (cwd: string, args: string[], opts: GitOpts = {}): Promise<Buffer> => Buffer.from(await run(cwd, args, opts, 'buffer'))
