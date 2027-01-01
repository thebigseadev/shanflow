// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { closeSync, copyFileSync, existsSync, fsyncSync, openSync, renameSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { fsyncDirBestEffort } from '../../platform/atomic-write'
import { Patience } from './patience'

const LOG_SUFFIXES = ['-journal', '-wal', '-shm']
const HELD_BY_ANOTHER_PROGRAM = ['EPERM', 'EBUSY', 'EACCES']
const SHORT_WAIT_MS = 2000

const isNotHeld = (error: unknown): boolean => !HELD_BY_ANOTHER_PROGRAM.includes(String((error as NodeJS.ErrnoException).code))

export function syncFileSync(file: string): void {
  const fd = new Patience(SHORT_WAIT_MS).retry(() => openSync(file, 'r+'), isNotHeld)
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

export function removeDatabase(file: string, patience = new Patience(SHORT_WAIT_MS)): void {
  for (const suffix of [...LOG_SUFFIXES, '']) patience.retry(() => rmSync(`${file}${suffix}`, { force: true }), isNotHeld)
}

export const copyFile = (from: string, to: string, patience: Patience): void => patience.retry(() => copyFileSync(from, to), isNotHeld)

export function putInPlace(newFile: string, file: string, aside: string, patience: Patience): void {
  const present = ['', ...LOG_SUFFIXES].filter((suffix) => existsSync(`${file}${suffix}`))
  for (const suffix of present) patience.retry(() => renameSync(`${file}${suffix}`, `${aside}${suffix}`), isNotHeld)
  patience.retry(() => renameSync(newFile, file), isNotHeld)
  fsyncDirBestEffort(dirname(file))
}
