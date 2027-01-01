// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, renameSync, symlinkSync } from 'fs'
import { join } from 'path'

const HAS_DATA = ['shanflow.db', 'app.json']

export function adoptUserDataDir(appData: string, name: string, legacy: readonly string[]): string {
  const dir = join(appData, name)
  if (HAS_DATA.some((file) => existsSync(join(dir, file)))) return dir
  const old = legacy.map((n) => join(appData, n)).find((p) => existsSync(p))
  if (!old) return dir
  try {
    renameSync(old, dir)
  } catch {
    return old
  }
  try {
    symlinkSync(dir, old, 'junction')
  } catch {
  }
  return dir
}
