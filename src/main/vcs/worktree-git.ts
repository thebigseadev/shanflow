// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'child_process'
import { homedir } from 'os'
import { promisify } from 'util'
import { assertGit } from './git-available'

const exec = promisify(execFile)

export async function git(cwd: string, args: string[], env?: Record<string, string>): Promise<string> {
  assertGit()
  const { stdout } = await exec('git', args, { cwd, maxBuffer: 64 * 1024 * 1024, ...(env && { env: { ...process.env, ...env } }) })
  return stdout
}

export function gitSentence(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e)
  const line = text.split('\n').map((l) => l.trim()).find((l) => /^(fatal|error):/.test(l))
  return (line ?? text).replace(/^(fatal|error):\s*/, '').replaceAll(homedir(), '~')
}

export async function gitOrSentence(cwd: string, args: string[], env?: Record<string, string>): Promise<string> {
  try {
    return await git(cwd, args, env)
  } catch (e) {
    throw new Error(gitSentence(e))
  }
}
