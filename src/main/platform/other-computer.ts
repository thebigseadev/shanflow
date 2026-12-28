// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { realpathSync } from 'node:fs'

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
