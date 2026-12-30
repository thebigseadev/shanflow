// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { logger } from './logger'
import { leadsAway, onOtherComputer } from './other-computer'

const log = logger('platform/checkout-roots')

export function checkoutRoots(cwd: string): [string, ...string[]] {
  const start = realpathOr(cwd)
  for (let dir = start; ; dir = dirname(dir)) {
    const dotGit = join(dir, '.git')
    const kind = entryKind(dotGit)
    if (kind === 'dir') return [dir]
    if (kind === 'file') return linkedWorktreeRoots(dotGit, dir)
    if (dirname(dir) === dir) return [start]
  }
}

export class GitElsewhereError extends Error {}

export function placeIn(folder: string, path: string): string {
  const place = resolve(folder, path.trim())
  if (onOtherComputer(path, folder) || leadsAway(place)) throw new GitElsewhereError('fatal: the project’s git files point to another computer')
  return place
}

function linkedWorktreeRoots(dotGitFile: string, worktreeTop: string): [string, ...string[]] {
  try {
    const gitdirLine = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGitFile, 'utf8'))?.[1]
    if (!gitdirLine) throw new Error('no gitdir line')
    const gitdir = placeIn(worktreeTop, gitdirLine)
    const commonDir = placeIn(gitdir, readFileSync(placeIn(gitdir, 'commondir'), 'utf8'))
    const pointsBack = placeIn(gitdir, readFileSync(placeIn(gitdir, 'gitdir'), 'utf8'))
    if (!sameEntry(dirname(gitdir), join(commonDir, 'worktrees')) || !sameEntry(pointsBack, dotGitFile)) throw new Error('not in the main repository’s record')
    const mainRoot = realpathSync(dirname(commonDir))
    return mainRoot === worktreeTop ? [mainRoot] : [mainRoot, worktreeTop]
  } catch (err) {
    log.warn(`main checkout of ${worktreeTop}: ${err instanceof Error ? err.message : String(err)}; using the worktree only`)
    return [worktreeTop]
  }
}

export function sameEntry(a: string, b: string): boolean {
  const [one, two] = [a, b].map((path) => lstatSync(path, { bigint: true, throwIfNoEntry: false }))
  return !!one?.ino && one.ino === two?.ino && one.dev === two.dev
}

function entryKind(path: string): 'dir' | 'file' | undefined {
  if (leadsAway(path)) return undefined
  try {
    const stat = statSync(path)
    if (stat.isDirectory()) return 'dir'
    return stat.isFile() ? 'file' : undefined
  } catch {
    return undefined
  }
}

export function nativeRealpathOr(path: string): string {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

export function realpathOr(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}
