// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { watchFolder } from '../platform/folder-watch'
import { logger } from '../platform/logger'

const log = logger('codex-rollouts')

const ROLLOUT = /^rollout-.+-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/
const HEAD_BYTES = 64 * 1024
const READ_RETRY_MS = [250, 1_000, 3_000]

export const codexSessionsDir = (): string => join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions')

export function rolloutThreadId(file: string): string | undefined {
  return ROLLOUT.exec(basename(file))?.[1]
}

export type RolloutHead = { cwd: string; subAgent: boolean }

export async function rolloutHead(file: string): Promise<RolloutHead | undefined> {
  const fd = await open(file, 'r').catch(() => undefined)
  if (!fd) return undefined
  try {
    const { buffer, bytesRead } = await fd.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)
    const meta = parseMeta(buffer.toString('utf8', 0, bytesRead).split('\n', 1)[0] ?? '')
    if (typeof meta?.cwd !== 'string') return undefined
    const source = meta.source
    const subAgent = typeof source === 'object' && source !== null && 'subagent' in source
    return { cwd: await realpath(meta.cwd).catch(() => meta.cwd as string), subAgent }
  } finally {
    await fd.close()
  }
}

function parseMeta(line: string): { cwd?: unknown; source?: unknown } | undefined {
  try {
    return (JSON.parse(line) as { payload?: { cwd?: unknown; source?: unknown } }).payload
  } catch {
    return undefined
  }
}

export function watchRollouts(
  root: string,
  onThread: (threadId: string, cwd: string) => void,
  retryMs: readonly number[] = READ_RETRY_MS
): () => void {
  if (!existsSync(dirname(root))) return () => {}
  const cwds = new Map<string, string | null>()
  const reading = new Set<string>()
  let closed = false
  const read = (threadId: string, file: string, attempt: number): void =>
    void rolloutHead(file).then((head) => {
      if (closed) return
      if (head === undefined) {
        if (attempt >= retryMs.length) return void reading.delete(threadId)
        return void setTimeout(() => read(threadId, file, attempt + 1), retryMs[attempt]).unref?.()
      }
      reading.delete(threadId)
      cwds.set(threadId, head.subAgent ? null : head.cwd)
      if (!head.subAgent) onThread(threadId, head.cwd)
    })
  const stop = watchFolder(root, { log, label: 'rollout', create: true, recursive: true }, (name) => {
    const threadId = rolloutThreadId(name)
    if (!threadId) return
    const known = cwds.get(threadId)
    if (known === null) return
    if (known !== undefined) return onThread(threadId, known)
    if (reading.has(threadId)) return
    reading.add(threadId)
    read(threadId, join(root, name), 0)
  })
  return () => {
    closed = true
    stop()
  }
}
