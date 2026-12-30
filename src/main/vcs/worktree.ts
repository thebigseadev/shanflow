// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import { constants, existsSync, readFileSync, realpathSync } from 'fs'
import { copyFile, mkdir, readdir, readFile, rm } from 'fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'path'
import type { WorktreeFacts } from '@shared/protocol'
import { placeIn, sameEntry } from '../platform/checkout-roots'
import { logger } from '../platform/logger'
import { isWithinPath } from '../platform/path-key'
import { canonicalPath, writerPath } from '../allowed-root'
import { appendExcludeLine } from './git-exclude'
import { git, gitOrSentence, gitSentence } from './worktree-git'
import { releaseAppLock } from './worktree-list'

export { copyChanges } from './worktree-copy'
export { listWorktrees, lockWorktree, unlockWorktree } from './worktree-list'

const wlog = logger('worktree')
const SEED_COPIES = 8
const SUBMODULE_MODE = '160000 '

export async function agentRepo(cwd: string, destination?: string): Promise<{ head: string; roots: string[] } | undefined> {
  if (destination && !writerPath(cwd, destination)) throw new Error('The worktree would be outside this folder.')
  const out = await git(cwd, ['rev-parse', '--git-common-dir', '--git-dir', 'HEAD']).catch(() => '')
  const [common, local, head] = out.trim().split('\n')
  if (!common || !local || !head) return undefined
  const root = realpathSync(resolve(cwd, common))
  const dir = realpathSync(resolve(cwd, local))
  const roots = basename(root) === '.git' ? [root] : []
  if (roots.length && dirname(dir) === join(root, 'worktrees')) roots.push(dir)
  return { head, roots }
}

export const worktreeFolders = (dir: string): Promise<string[]> => readdir(dir).catch(() => [])

export async function addWorktree(
  projectPath: string,
  wtPath: string,
  branch: string,
  createOffBase?: string
): Promise<string> {
  const args = createOffBase
    ? ['worktree', 'add', wtPath, '-b', branch, createOffBase]
    : ['worktree', 'add', wtPath, branch]
  try {
    await git(projectPath, args)
  } catch (e) {
    throw new Error(gitSentence(e))
  }
  const real = realpathSync(wtPath)
  await excludeFromCheckout(projectPath, dirname(real)).catch((e) => wlog.warn(`worktrees folder not excluded: ${gitSentence(e)}`))
  return real
}

async function excludeFromCheckout(projectPath: string, dir: string): Promise<void> {
  const [top = '', common = ''] = (await git(projectPath, ['rev-parse', '--show-toplevel', '--git-common-dir'])).trim().split('\n')
  const rel = relative(top, dir)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return
  appendExcludeLine(join(resolve(projectPath, common), 'info', 'exclude'), `/${rel.split(sep).join('/')}/`)
}

async function recordOf(projectPath: string, wtPath: string): Promise<string | undefined> {
  const pathIn = async (file: string): Promise<string> => (await readFile(file, 'utf8').catch(() => '')).replace(/^gitdir: /, '').trim()
  const record = placeIn(wtPath, await pathIn(join(wtPath, '.git')))
  const common = (await git(projectPath, ['rev-parse', '--git-common-dir'])).trim()
  const ours = sameEntry(dirname(record), resolve(projectPath, common, 'worktrees'))
  return ours && sameEntry(dirname(placeIn(record, await pathIn(join(record, 'gitdir')))), wtPath) ? record : undefined
}

async function removeFolder(wtPath: string, record: string): Promise<void> {
  for (const name of await readdir(wtPath)) if (name !== '.git') await rm(join(wtPath, name), { recursive: true, force: true })
  await rm(wtPath, { recursive: true, force: true })
  await rm(record, { recursive: true, force: true })
}

export async function removeWorktree(
  projectPath: string,
  wtPath: string,
  opts: { force: boolean; deleteBranch?: string | undefined; forceDeleteBranch?: boolean; missing?: boolean | undefined }
): Promise<void> {
  const record = await recordOf(projectPath, wtPath)
  if (record && opts.missing) throw new Error(`The folder of ${basename(wtPath)} is back.`)
  if (!opts.force && !record) throw new Error(`The folder of ${basename(wtPath)} is not that worktree.`)
  if (!record) return wlog.warn(`${wtPath} is not that worktree: its folder, branch and git record stay`)
  await releaseAppLock(projectPath, wtPath).catch((e) => wlog.warn(`lock not released for ${wtPath}: ${gitSentence(e)}`))
  if (opts.force) await removeFolder(wtPath, record)
  else await git(projectPath, ['-c', 'status.showUntrackedFiles=all', 'worktree', 'remove', wtPath])
  if (opts.deleteBranch) {
    try {
      await git(projectPath, ['branch', opts.forceDeleteBranch ? '-D' : '-d', opts.deleteBranch])
    } catch (e) {
      wlog.warn(`branch ${opts.deleteBranch} not deleted: ${e instanceof Error ? e.message : e}`)
    }
  }
}

async function uncommitted(dir: string): Promise<string[]> {
  const lines = (await git(dir, ['status', '--porcelain', '--untracked-files=all'])).split('\n').filter(Boolean)
  const tracked = (await git(dir, ['ls-files', '--stage', '-z'])).split('\0')
  for (const entry of tracked.filter((line) => line.startsWith(SUBMODULE_MODE))) {
    const path = entry.slice(entry.indexOf('\t') + 1)
    const sub = join(dir, path)
    const above = await git(sub, ['rev-parse', '--show-prefix']).catch(() => 'missing')
    if (above.trim() || lines.some((line) => line.slice(3) === path)) continue
    if ((await uncommitted(sub)).length) lines.push(` M ${path}`)
  }
  return lines
}

async function otherRepos(dir: string): Promise<string[]> {
  const others = (await git(dir, ['ls-files', '-z', '--others'])).split('\0')
  return others.filter((path) => path.endsWith('/')).map((path) => path.slice(0, -1))
}

export async function worktreeFacts(
  wtPath: string,
  branch: string,
  base: string
): Promise<WorktreeFacts> {
  const [lines, repos] = await Promise.all([uncommitted(wtPath), otherRepos(wtPath)])
  const untrackedFiles = lines.filter((l) => l.startsWith('??')).length
  const uncommittedFiles = lines.length - untrackedFiles

  let branchOnlyCommits = 0
  try {
    const refs = (await git(wtPath, ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes']))
      .split('\n')
      .filter(Boolean)
      .filter((r) => r !== `refs/heads/${branch}`)
    const out = await git(wtPath, ['rev-list', '--count', branch, 'HEAD', ...refs.map((r) => `^${r}`)])
    branchOnlyCommits = parseInt(out.trim(), 10) || 0
  } catch (e) {
    wlog.warn(`branch-only count failed: ${e instanceof Error ? e.message : String(e)}`, branch)
    branchOnlyCommits = 1
  }

  let files = 0
  let additions = 0
  let deletions = 0
  try {
    const mergeBase = (await git(wtPath, ['merge-base', base, branch])).trim()
    const stat = await git(wtPath, ['diff', '--shortstat', mergeBase])
    files = parseInt(/(\d+) files? changed/.exec(stat)?.[1] ?? '0', 10)
    additions = parseInt(/(\d+) insertions?/.exec(stat)?.[1] ?? '0', 10)
    deletions = parseInt(/(\d+) deletions?/.exec(stat)?.[1] ?? '0', 10)
  } catch (e) {
    wlog.debug(`merge-base diff failed vs ${base}: ${e instanceof Error ? e.message : e}`)
  }
  return { uncommittedFiles, untrackedFiles, branchOnlyCommits, files, additions, deletions, ...(repos.length && { otherRepos: repos }) }
}

export async function changedFileCount(projectPath: string): Promise<number> {
  const out = await git(projectPath, ['status', '--porcelain', '--untracked-files=all'])
  return out.split('\n').filter(Boolean).length
}

export async function carryChanges(projectPath: string, wtPath: string): Promise<void> {
  const tag = `shanflow-move-${randomUUID()}`
  await gitOrSentence(projectPath, ['stash', 'push', '--include-untracked', '-m', tag])
  const sha = await stashOf(projectPath, tag)
  if (!sha) return
  try {
    await gitOrSentence(wtPath, ['stash', 'apply', '--index', sha])
  } catch (e) {
    await giveBack(projectPath, sha, tag)
    throw e
  }
  await dropStash(projectPath, tag)
}

async function stashEntry(cwd: string, tag: string): Promise<{ sha: string; ref: string } | undefined> {
  const out = await git(cwd, ['stash', 'list', '--format=%H %gd %gs'])
  const line = out.split('\n').find((l) => l.endsWith(`: ${tag}`))
  if (!line) return undefined
  const [sha = '', ref = ''] = line.split(' ')
  return { sha, ref }
}

const stashOf = async (cwd: string, tag: string): Promise<string | undefined> => (await stashEntry(cwd, tag))?.sha

async function dropStash(cwd: string, tag: string): Promise<void> {
  const entry = await stashEntry(cwd, tag)
  if (entry) await git(cwd, ['stash', 'drop', entry.ref]).catch((e) => wlog.warn(`stash ${tag} not dropped: ${gitSentence(e)}`))
}

async function giveBack(projectPath: string, sha: string, tag: string): Promise<void> {
  try {
    await git(projectPath, ['stash', 'apply', '--index', sha])
    await dropStash(projectPath, tag)
  } catch (e) {
    wlog.error(`changes not restored to ${projectPath}; they are kept in git stash "${tag}": ${gitSentence(e)}`)
  }
}

export async function seedWorktree(projectPath: string, wtPath: string): Promise<number> {
  const includeFile = join(projectPath, '.worktreeinclude')
  if (!existsSync(includeFile)) return 0
  const patterns = parseIgnoreSyntax(readFileSync(includeFile, 'utf8'))
  if (patterns.length === 0) return 0
  const ignored = (await git(projectPath, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard']))
    .split('\0')
    .filter(Boolean)
  const real = canonicalPath(wtPath)
  let copied = 0
  const waiting = ignored.values()
  const copyNext = async (): Promise<void> => {
    for (const rel of waiting) {
      if (!matchesInclude(patterns, rel)) continue
      const dst = join(wtPath, rel)
      try {
        if (!isWithinPath(canonicalPath(dirname(dst)), real)) throw new Error('its folder leads out of the worktree')
        await mkdir(dirname(dst), { recursive: true })
        await copyFile(join(projectPath, rel), dst, constants.COPYFILE_EXCL)
        copied++
      } catch (e) {
        wlog.warn(`seed copy failed for ${rel}: ${e instanceof Error ? e.message : e}`)
      }
    }
  }
  await Promise.all(Array.from({ length: SEED_COPIES }, copyNext))
  wlog.info(`seeded ${copied} file(s) into ${wtPath}`)
  return copied
}

interface IncludePattern {
  regex: RegExp
  negated: boolean
  dirOnly: boolean
}

export function parseIgnoreSyntax(text: string): IncludePattern[] {
  const patterns: IncludePattern[] = []
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '')
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    let pat = line.trim()
    const negated = pat.startsWith('!')
    if (negated) pat = pat.slice(1)
    const dirOnly = pat.endsWith('/')
    if (dirOnly) pat = pat.slice(0, -1)
    const anchored = pat.startsWith('/') || pat.slice(0, -1).includes('/')
    if (pat.startsWith('/')) pat = pat.slice(1)
    let re = ''
    for (let i = 0; i < pat.length; i++) {
      const c = pat[i]
      if (c === undefined) continue
      if (c === '*') {
        if (pat[i + 1] === '*') {
          re += pat[i + 2] === '/' ? '(?:[^/]+/)*' : '.*'
          i += pat[i + 2] === '/' ? 2 : 1
        } else re += '[^/]*'
      } else if (c === '?') re += '[^/]'
      else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    }
    const prefix = anchored ? '^' : '(?:^|.*/)'
    const suffix = dirOnly ? '/.+$' : '(?:/.*)?$'
    patterns.push({ regex: new RegExp(`${prefix}${re}${suffix}`), negated, dirOnly })
  }
  return patterns
}

export function matchesInclude(patterns: IncludePattern[], path: string): boolean {
  let included = false
  for (const p of patterns) {
    if (p.regex.test(path)) included = !p.negated
  }
  return included
}
