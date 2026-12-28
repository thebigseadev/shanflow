// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { open, readFile, stat } from 'fs/promises'
import { resolve } from 'path'
import { langFromExt, imageMime } from '@shared/file-lang'
import type { FileContent } from '@shared/protocol'
import { isWithin } from '../platform/is-within'

const MAX_BYTES = 5 * 1024 * 1024
const SNIFF_BYTES = 8192

export function resolveWithin(root: string, relPath: string): string | null {
  const r = resolve(root)
  const abs = resolve(r, relPath)
  return isWithin(r, abs) ? abs : null
}

export async function readFileForViewer(path: string, line?: number): Promise<FileContent> {
  let size = 0
  try {
    size = (await stat(path)).size
  } catch {
    return { kind: 'missing', path }
  }

  const mime = imageMime(path)
  if (mime) {
    if (size > MAX_BYTES) return { kind: 'binary', path, size }
    try {
      return {
        kind: 'image',
        path,
        dataUrl: `data:${mime};base64,${(await readFile(path)).toString('base64')}`,
        size
      }
    } catch {
      return { kind: 'missing', path }
    }
  }

  let buf: Buffer
  try {
    const fh = await open(path, 'r')
    try {
      const cap = Math.min(size, MAX_BYTES)
      buf = Buffer.alloc(cap)
      await fh.read(buf, 0, cap, 0)
    } finally {
      await fh.close()
    }
  } catch {
    return { kind: 'missing', path }
  }

  const sniffLen = Math.min(SNIFF_BYTES, buf.length)
  for (let i = 0; i < sniffLen; i++) {
    if (buf[i] === 0) return { kind: 'binary', path, size }
  }

  const raw = buf.toString('utf-8')
  const lines = raw.split('\n')
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()

  const truncated = size > MAX_BYTES
  const text = lines.join('\n')

  return {
    kind: 'text',
    path,
    text,
    ...(truncated ? {} : { totalLines: lines.length }),
    truncated,
    size,
    lang: langFromExt(path),
    ...(line !== undefined ? { line } : {})
  }
}
