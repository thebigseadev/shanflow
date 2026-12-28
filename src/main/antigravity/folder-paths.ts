// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { globSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path'
import { onUnknownComputer } from '../platform/other-computer'

export function localPath(path: string, platform: NodeJS.Platform = process.platform): string {
  let p = path
  if (/^file:[\\/]/i.test(p)) {
    try {
      const { host, pathname } = new URL(p)
      p = decodeURIComponent(host && platform === 'win32' ? `//${host}${pathname}` : pathname)
    } catch {
      return path.slice('file:'.length)
    }
  }
  return platform === 'win32' ? p.replace(/^[\\/](?=[A-Za-z]:)/, '') : p
}

const named = (path: string, home = homedir()): string => localPath(path).replace(/^~(?=[\\/]|$)/, home)

export const absolute = (path: string, cwd: string, home?: string): string => resolve(cwd, named(path, home))

export const placed = (path: string, cwd: string, home?: string): string => real(absolute(path, cwd, home))

export function certainPlace(path: string, cwd: string, home?: string): string | undefined {
  const { from, parts } = stepsOf(named(path, home), cwd)
  const followed = parts.reduce((at, part) => real(join(at, part)), from)
  return followed === placed(path, cwd, home) ? followed : undefined
}

export const isAway = (path: string, folders: readonly string[]): boolean => onUnknownComputer(localPath(path), folders)

export function shownPath(path: string, cwd: string): string {
  if (!isAbsolute(path) || !cwd) return path
  if (!path.includes('..') || (!isAway(path, [cwd]) && certainPlace(path, cwd))) return relative(cwd, path)
  return path.startsWith(cwd + sep) ? path.slice(cwd.length + 1) : path
}

function stepsOf(path: string, cwd: string): { from: string; parts: string[] } {
  const root = isAbsolute(path) ? parse(path).root : ''
  return { from: real(root || cwd), parts: path.slice(root.length).split(sep === '/' ? '/' : /[\\/]/).filter(Boolean) }
}

export function real(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    const parent = dirname(path)
    return parent === path ? path : join(real(parent), basename(path))
  }
}

const MOST_MATCHES = 5000

function matchesIn(dir: string, part: string): string[] {
  if (!/[*?[]/.test(part)) return [real(join(dir, part))]
  return globSync(part, { cwd: dir, withFileTypes: true }).map((e) => (e.isSymbolicLink() ? real(join(dir, e.name)) : join(dir, e.name)))
}

export function shellGlob(glob: string, cwd: string): string[] | undefined {
  const { from, parts } = stepsOf(glob, cwd)
  let at = [from]
  for (const part of parts) {
    at = at.flatMap((dir) => matchesIn(dir, part))
    if (at.length > MOST_MATCHES) return undefined
  }
  return at
}

export const isFolder = (path: string, ifMissing: boolean): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return ifMissing
  }
}

export function within(root: string, path: string): boolean {
  const rel = relative(root, path)
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}
