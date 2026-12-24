// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { copyFile, mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { gitOrSentence } from './worktree-git'

export async function copyChanges(from: string, wtPath: string): Promise<void> {
  const scratch = await mkdtemp(join(tmpdir(), 'shanflow-fork-'))
  const env = { GIT_INDEX_FILE: join(scratch, 'index') }
  const tree = async (): Promise<string> => (await gitOrSentence(from, ['write-tree'], env)).trim()
  try {
    const index = (await gitOrSentence(from, ['rev-parse', '--git-path', 'index'])).trim()
    await copyFile(resolve(from, index), env.GIT_INDEX_FILE)
    const staged = await tree().catch(() => 'HEAD')
    await gitOrSentence(from, ['add', '--all'], env)
    await gitOrSentence(wtPath, ['read-tree', '--reset', '-u', await tree()])
    await gitOrSentence(wtPath, ['read-tree', staged])
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}
