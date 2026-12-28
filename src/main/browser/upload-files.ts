// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { realpath, stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { isSharePath } from '@shared/share-path'
import { browserError } from './errors'

export interface UploadFile {
  path: string
  size: number
}

export async function fileToUpload(path: string): Promise<UploadFile> {
  if (!isAbsolute(path)) throw browserError.badInput(`${path} is not an absolute path.`)
  if (isSharePath(path)) throw browserError.badInput(`${path} is on another computer. Copy it to this one first.`)
  const s = await stat(path).catch(() => undefined)
  if (!s?.isFile()) throw browserError.badInput(`${path} is not a file.`)
  return { path: await realpath(path), size: s.size }
}
