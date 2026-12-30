// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, dirname } from 'path'
import type { BranchInfo } from '@shared/protocol'
import { logger } from '../platform/logger'
import { runGit } from '../vcs/git-run'

export { gitElsewhere } from '../vcs/git-run'

export const clog = logger('changes')

export const git = (cwd: string, args: string[]): Promise<string> => runGit(cwd, args)

const repoCache = new Map<string, { val: boolean; at: number }>()
const REPO_TTL_MS = 10_000

export async function isGitRepo(cwd: string): Promise<boolean> {
  const hit = repoCache.get(cwd)
  if (hit && Date.now() - hit.at < REPO_TTL_MS) return hit.val
  let val = false
  try {
    const out = await git(cwd, ['rev-parse', '--is-inside-work-tree'])
    val = out.trim() === 'true'
  } catch {
    val = false
  }
  repoCache.set(cwd, { val, at: Date.now() })
  return val
}

export async function gitBranch(cwd: string): Promise<string | null> {
  try {
    return (await git(cwd, ['symbolic-ref', '--short', '-q', 'HEAD'])).trim() || null
  } catch {
    return null
  }
}

export async function initRepo(cwd: string): Promise<string | null> {
  try {
    await git(cwd, ['init'])
    return null
  } catch (e) {
    return (e as { stderr?: string }).stderr?.trim() || String(e)
  } finally {
    repoCache.delete(cwd)
  }
}

export async function listBranches(cwd: string): Promise<BranchInfo[]> {
  if (!(await isGitRepo(cwd))) return []
  let out = ''
  try {
    out = await git(cwd, [
      'for-each-ref',
      'refs/heads',
      '--sort=-committerdate',
      '--format=%(refname:short)%1f%(committerdate:unix)%1f%(HEAD)'
    ])
  } catch (e) {
    clog.warn(`listBranches failed in ${cwd}: ${e instanceof Error ? e.message : e}`)
    return []
  }
  let defaultName: string | null = null
  try {
    const head = (await git(cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).trim()
    defaultName = head.replace(/^origin\//, '') || null
  } catch {
  }
  const branches: BranchInfo[] = out
    .split('\n')
    .filter((l) => l.includes('\x1f'))
    .map((l) => {
      const [name, unix, head] = l.split('\x1f')
      return {
        name: (name ?? '').trim(),
        isDefault: false,
        current: head?.trim() === '*',
        lastCommitAt: (parseInt(unix ?? '0', 10) || 0) * 1000
      }
    })
  const byName = new Set(branches.map((b) => b.name))
  const def = defaultName && byName.has(defaultName)
    ? defaultName
    : ['main', 'master'].find((n) => byName.has(n)) ?? null
  for (const b of branches) b.isDefault = b.name === def
  branches.sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.lastCommitAt - a.lastCommitAt)
  return branches
}

export async function repoRoot(path: string): Promise<string | null> {
  try {
    return (await git(dirname(path), ['rev-parse', '--show-toplevel'])).trim() || null
  } catch {
    return null
  }
}

export async function repoPathOf(path: string): Promise<{ root: string; rel: string } | null> {
  const root = await repoRoot(path)
  if (!root) return null
  const prefix = (await git(dirname(path), ['rev-parse', '--show-prefix']).catch(() => '')).trim()
  return { root, rel: `${prefix}${basename(path)}` }
}
