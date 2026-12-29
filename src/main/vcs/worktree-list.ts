// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { statSync } from 'fs'
import { readdir, readFile } from 'fs/promises'
import { dirname, join, resolve } from 'path'
import { leadsAway } from '../platform/other-computer'
import { pathKey, samePath } from '../platform/path-key'
import { git } from './worktree-git'

const LOCK_REASON = 'In use by a ShanFlow session. Remove it in ShanFlow.'

type Lock = 'app' | 'other'

export interface GitWorktree {
  path: string
  branch: string | null
  prunable?: true
  locked?: Lock
}

const isLinked = (path: string): boolean => !!statSync(join(path, '.git'), { throwIfNoEntry: false })?.isFile()

const entryOf = (w: Partial<GitWorktree>, main: boolean): GitWorktree => ({
  path: w.path ?? '',
  branch: w.branch ?? null,
  ...((w.prunable || !(main || isLinked(w.path ?? ''))) && { prunable: true as const })
})

function readField(current: Partial<GitWorktree>, line: string): void {
  if (line.startsWith('branch ')) current.branch = line.slice('branch '.length).trim().replace(/^refs\/heads\//, '')
  else if (line.startsWith('prunable')) current.prunable = true
}

async function locksOf(projectPath: string): Promise<Map<string, Lock>> {
  const common = (await git(projectPath, ['rev-parse', '--git-common-dir'])).trim()
  const dir = resolve(projectPath, common, 'worktrees')
  const locks = new Map<string, Lock>()
  for (const id of await readdir(dir).catch(() => [])) {
    const read = async (name: string): Promise<string | undefined> =>
      leadsAway(join(dir, id, name)) ? undefined : readFile(join(dir, id, name), 'utf8').catch(() => undefined)
    const [link, reason] = await Promise.all([read('gitdir'), read('locked')])
    if (link && reason !== undefined) locks.set(pathKey(dirname(resolve(dir, id, link.trim()))), reason.trim() === LOCK_REASON ? 'app' : 'other')
  }
  return locks
}

export async function listWorktrees(projectPath: string): Promise<GitWorktree[]> {
  const out = await git(projectPath, ['worktree', 'list', '--porcelain'])
  const entries: GitWorktree[] = []
  let current: Partial<GitWorktree> = {}
  for (const line of out.split('\n')) {
    if (line.startsWith('worktree ')) current = { path: line.slice('worktree '.length).trim() }
    else if (line === '' && current.path) {
      entries.push(entryOf(current, !entries.length))
      current = {}
    } else readField(current, line)
  }
  if (current.path) entries.push(entryOf(current, !entries.length))
  const locks = await locksOf(projectPath)
  return entries.map((w) => {
    const locked = locks.get(pathKey(w.path))
    return locked ? { ...w, locked } : w
  })
}

export async function lockWorktree(projectPath: string, wtPath: string): Promise<void> {
  await git(projectPath, ['worktree', 'lock', '--reason', LOCK_REASON, wtPath])
}

export async function unlockWorktree(projectPath: string, wtPath: string): Promise<void> {
  await git(projectPath, ['worktree', 'unlock', wtPath])
}

export async function releaseAppLock(projectPath: string, wtPath: string): Promise<void> {
  const entry = (await listWorktrees(projectPath)).find((w) => samePath(w.path, wtPath))
  if (entry?.locked === 'app') await unlockWorktree(projectPath, entry.path)
}
