// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join, resolve } from 'path'
import { isWithin } from './platform/is-within'

const AGY_FILES = ['hooks.json', 'mcp_config.json', 'plugins.json', 'plugins']

const IN_FOLDER: Record<string, readonly string[]> = {
  '.claude': ['settings.json', 'settings.local.json', 'hooks', 'skills', 'agents', 'commands'],
  '.codex': [],
  '.agents': AGY_FILES,
  '.agent': AGY_FILES,
  _agents: AGY_FILES,
  _agent: AGY_FILES,
  '.gemini': ['config.json', 'settings.json', ...AGY_FILES],
  '.mcp.json': []
}

const IN_GIT = ['hooks', 'config', 'config.worktree', 'commondir', 'modules']

const escaped = (name: string): string => name.replaceAll('.', '\\.')
const END = '[. ]*(?:[\\\\/:]|$)'
const GUARDED = new RegExp(
  `(?:^|[\\\\/])(?:${Object.entries(IN_FOLDER)
    .map(([dir, files]) => (files.length ? `${escaped(dir)}[. ]*[\\\\/](?:${files.map(escaped).join('|')})` : escaped(dir)))
    .join('|')})${END}`,
  'i'
)

export const isGuardedFile = (path: string): boolean => GUARDED.test(path)

const exists = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false }) !== undefined

function inFolder(cwd: string): string[] {
  return Object.entries(IN_FOLDER).flatMap(([dir, files]) => {
    const folder = join(cwd, dir)
    if (!files.length || !exists(folder)) return [folder]
    return files.map((file) => join(folder, file))
  })
}

export function guardedPaths(cwd: string, gitRoots: readonly string[]): string[] {
  const pointer = join(cwd, '.git')
  const linked = lstatSync(pointer, { throwIfNoEntry: false })?.isFile() ? [pointer] : []
  return [...inFolder(cwd), ...linked, ...gitRoots.flatMap((root) => IN_GIT.map((name) => join(root, name)))]
}

export const worktreeRecords = (gitRoots: readonly string[]): string[] => gitRoots.slice(0, 1).map((root) => join(root, 'worktrees'))

export function otherWorktrees(cwd: string, gitRoots: readonly string[]): string[] {
  const own = realpathSync(cwd)
  const home = join(own, '.claude', 'worktrees')
  const writable = [own, realpathSync(tmpdir()), '/tmp', '/private/tmp']
  const folders = worktreeRecords(gitRoots)
    .filter(exists)
    .flatMap((records) => readdirSync(records).map((name) => join(records, name, 'gitdir')))
    .filter(exists)
    .map((file) => dirname(resolve(dirname(file), readFileSync(file, 'utf8').trim())))
    .filter((folder) => writable.some((root) => isWithin(root, folder)) && !isWithin(home, folder) && !isWithin(folder, own))
  return [home, ...folders]
}

export const guardedPatterns = (cwd: string, gitRoots: readonly string[]): string[] => [
  ...Object.keys(IN_FOLDER).map((name) => join(cwd, '*', '**', name)),
  ...worktreeRecords(gitRoots).flatMap((records) => ['commondir', 'gitdir', 'config.worktree'].map((file) => join(records, '*', file)))
]
