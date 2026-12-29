// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readlinkSync, realpathSync } from 'node:fs'
import { dirname, join, parse, resolve } from 'node:path'

const MAX_LINKS = 40

const hostOf = (path: string): string | undefined => /^[\\/](?:[\\/]|\?\?[\\/])(?:[?.][\\/]UNC[\\/])?([^\\/]*)/i.exec(path)?.[1]?.toLowerCase()

function realHostOf(folder: string): string | undefined {
  try {
    return hostOf(realpathSync.native(folder))
  } catch {
    return undefined
  }
}

const hostNamedIn = (path: string): string | undefined => (process.platform === 'win32' ? hostOf(path.trim()) : undefined)

export function onUnknownComputer(path: string, folders: readonly string[]): boolean {
  const host = hostNamedIn(path)
  return host !== undefined && !folders.some((folder) => hostOf(folder) === host)
}

export function onOtherComputer(path: string, folder: string): boolean {
  const host = hostNamedIn(path)
  return host !== undefined && host !== hostOf(folder) && host !== realHostOf(folder)
}

function linkAt(path: string): string | undefined {
  try {
    return readlinkSync(path)
  } catch {
    return undefined
  }
}

export function leadsAway(path: string, from = parse(path).root, left = MAX_LINKS): boolean {
  if (process.platform !== 'win32') return false
  const parts = path.slice(from.length).split(/[\\/]+/)
  let at = from
  for (const [i, part] of parts.entries()) {
    at = join(at, part)
    const target = linkAt(at)
    if (target === undefined) continue
    return !left || onOtherComputer(target, from) || leadsAway(resolve(dirname(at), target, ...parts.slice(i + 1)), undefined, left - 1)
  }
  return false
}
