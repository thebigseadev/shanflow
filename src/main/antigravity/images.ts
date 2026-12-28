// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { onUnknownComputer } from '../platform/other-computer'
import { mediaDir } from './ledger'

const safe = (itemId: string): string => itemId.replace(/[^a-zA-Z0-9_-]/g, '_')

export function mediaCopier(saveDir: () => string, cid: () => string): (path: string, itemId: string) => string {
  return (path, itemId) => {
    const dir = mediaDir(saveDir(), cid())
    if (dirname(path) === dir || onUnknownComputer(path, [dir])) return path
    const copy = join(dir, `gen-${safe(itemId)}${extname(path) || '.png'}`)
    if (existsSync(copy)) return copy
    try {
      mkdirSync(dir, { recursive: true })
      copyFileSync(path, copy)
      return copy
    } catch {
      return path
    }
  }
}

export function imageDataUrl(path: string, mimeType: string): string | undefined {
  if (!basename(dirname(path)).endsWith('.media') || !basename(path).startsWith('acp-')) return undefined
  try {
    return `data:${mimeType};base64,${readFileSync(path).toString('base64')}`
  } catch {
    return undefined
  }
}
