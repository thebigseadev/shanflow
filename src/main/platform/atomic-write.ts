// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync
} from 'fs'
import { open, rm } from 'fs/promises'
import { dirname } from 'path'

export function atomicWriteSync(path: string, data: string | Buffer): void {
  const tmp = `${path}.tmp`
  rmSync(tmp, { force: true })
  const fd = openSync(tmp, 'wx')
  try {
    try {
      if (typeof data === 'string') writeSync(fd, data, null, 'utf8')
      else writeSync(fd, data)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(tmp, path)
  } catch (err) {
    rmSync(tmp, { force: true })
    throw err
  }
  fsyncDirBestEffort(dirname(path))
}

export interface StagedWrite {
  commit(): void
  discard(): void
}

export async function stageAtomicWrite(path: string, data: string): Promise<StagedWrite> {
  const tmp = `${path}.next.tmp`
  await rm(tmp, { force: true })
  const file = await open(tmp, 'wx')
  try {
    try {
      await file.writeFile(data, 'utf8')
      await file.sync()
    } finally {
      await file.close()
    }
  } catch (err) {
    await rm(tmp, { force: true })
    throw err
  }
  return {
    commit: () => {
      renameSync(tmp, path)
      void fsyncDir(dirname(path))
    },
    discard: () => void rm(tmp, { force: true }).catch(() => {})
  }
}

async function fsyncDir(dir: string): Promise<void> {
  const handle = await open(dir, 'r').catch(() => undefined)
  if (!handle) return
  await handle.sync().catch(() => {})
  await handle.close().catch(() => {})
}

export function fsyncDirBestEffort(dir: string): void {
  let fd: number | undefined
  try {
    fd = openSync(dir, 'r')
    fsyncSync(fd)
  } catch {
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

export type LoadedFile<T> = { present: true; value: T } | { present: false }

export function loadJsonFileSync<T>(path: string): LoadedFile<T> {
  if (!existsSync(path)) return { present: false }
  const raw = readFileSync(path, 'utf8')
  try {
    return { present: true, value: JSON.parse(raw) as T }
  } catch {
    keepCorruptFileAside(path)
    return { present: false }
  }
}

function keepCorruptFileAside(path: string): void {
  renameSync(path, `${path}.corrupt-${Date.now()}`)
}
