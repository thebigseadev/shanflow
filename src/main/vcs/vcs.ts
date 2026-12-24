// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'
import { promisify } from 'util'
import type { UnpushedCommit, VcsState } from '@shared/protocol'
import { isGitRepo, gitBranch } from '../changes/git-exec'
import { DIFF } from '../changes/diff-parse'
import { logger } from '../platform/logger'
import { ghInstalled } from './push/gh'
import { glabInstalled, isGitLabRemote } from './gitlab'
import { assertGit } from './git-available'

const exec = promisify(execFile)
const vlog = logger('vcs')

async function git(cwd: string, args: string[]): Promise<string> {
  assertGit()
  const { stdout } = await exec('git', args, { cwd, maxBuffer: 32 * 1024 * 1024 })
  return stdout
}

async function hasOriginRemote(cwd: string): Promise<boolean> {
  try {
    const out = await git(cwd, ['remote'])
    return out.split('\n').map((s) => s.trim()).includes('origin')
  } catch {
    return false
  }
}

async function hasUpstream(cwd: string): Promise<boolean> {
  try {
    await git(cwd, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'])
    return true
  } catch {
    return false
  }
}

async function unpushedCommits(cwd: string): Promise<UnpushedCommit[]> {
  const range = (await hasUpstream(cwd)) ? ['@{u}..HEAD'] : ['HEAD', '--not', '--remotes']
  try {
    const out = await git(cwd, ['log', ...range, '--format=%h%x1f%at%x1f%s'])
    return out
      .split('\n')
      .filter((l) => l.includes('\x1f'))
      .map((l) => {
        const [hash, at, subject] = l.split('\x1f')
        return { hash: (hash ?? '').trim(), subject: (subject ?? '').trim(), at: Number(at) * 1000 }
      })
  } catch {
    return []
  }
}

async function headShort(cwd: string): Promise<string | null> {
  try {
    return (await git(cwd, ['rev-parse', '--short', 'HEAD'])).trim() || null
  } catch {
    return null
  }
}

export async function probe(cwd: string): Promise<VcsState> {
  if (!(await isGitRepo(cwd))) {
    return { git: false, remote: false, gh: false, gitlab: false, branch: null, unpushed: [], head: null }
  }
  const [branch, remote, gitlab, head] = await Promise.all([
    gitBranch(cwd),
    hasOriginRemote(cwd),
    isGitLabRemote(cwd),
    headShort(cwd)
  ])
  const [gh, unpushed] = await Promise.all([
    gitlab ? glabInstalled() : ghInstalled(),
    remote ? unpushedCommits(cwd) : []
  ])
  return { git: true, remote, gh, gitlab, branch, unpushed, head }
}

async function renameSources(cwd: string, paths: string[]): Promise<string[]> {
  const wanted = new Set(paths)
  const fields = (await git(cwd, ['diff', '--cached', '--name-status', '-M', '-z']).catch(() => '')).split('\0')
  const sources: string[] = []
  for (let i = 0; i < fields.length; ) {
    const status = fields[i] ?? ''
    if (status.startsWith('R') && wanted.has(fields[i + 2] ?? '')) sources.push(fields[i + 1] ?? '')
    i += status.startsWith('R') || status.startsWith('C') ? 3 : 2
  }
  return sources
}

async function addable(cwd: string, paths: string[]): Promise<string[]> {
  const out = await git(cwd, ['diff', '--cached', '--name-only', '--diff-filter=D', '--no-renames', '-z'])
  const removed = new Set(out.split('\0'))
  return paths.filter((p) => !removed.has(p) || existsSync(join(cwd, p)))
}

export async function commit(cwd: string, paths: string[], message: string): Promise<void> {
  if (paths.length === 0) throw new Error('No files selected to commit')
  const toAdd = await addable(cwd, paths)
  if (toAdd.length) await git(cwd, ['add', '--', ...toAdd])
  await git(cwd, ['commit', '-m', message, '--', ...paths, ...(await renameSources(cwd, paths))])
}

export async function track(cwd: string, paths: string[]): Promise<void> {
  if (paths.length === 0) throw new Error('No files to add')
  await git(cwd, ['add', '--', ...paths])
}

const MAX_DRAFT_DIFF = 20_000

export async function draftContext(
  cwd: string,
  paths: string[]
): Promise<{ diff: string; recentSubjects: string[] }> {
  let diff = ''
  if (paths.length) {
    try {
      diff = (await git(cwd, [...DIFF, 'HEAD', '--', ...paths])).slice(0, MAX_DRAFT_DIFF)
    } catch (e) {
      vlog.debug(`draftContext diff failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  let recentSubjects: string[] = []
  try {
    const out = await git(cwd, ['log', '-10', '--format=%s'])
    recentSubjects = out.split('\n').map((s) => s.trim()).filter(Boolean)
  } catch {
  }
  return { diff, recentSubjects }
}

const MAX_PR_SUBJECTS = 20

export async function prDraftContext(
  cwd: string,
  base?: string
): Promise<{ diff: string; recentSubjects: string[] }> {
  const ref = base?.trim()
  let diff = ''
  let recentSubjects: string[] = []
  if (ref) {
    try {
      diff = (await git(cwd, [...DIFF, `${ref}...HEAD`])).slice(0, MAX_DRAFT_DIFF)
    } catch (e) {
      vlog.debug(`prDraftContext diff failed: ${e instanceof Error ? e.message : e}`)
    }
    try {
      const out = await git(cwd, ['log', `${ref}..HEAD`, '--format=%s'])
      recentSubjects = out.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, MAX_PR_SUBJECTS)
    } catch {
    }
  }
  if (!diff && recentSubjects.length === 0) return draftContext(cwd, [])
  return { diff, recentSubjects }
}
