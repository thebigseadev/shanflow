// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createReadStream } from 'node:fs'
import { realpath } from 'node:fs/promises'
import { basename } from 'node:path'
import { createZstdDecompress } from 'node:zlib'
import { rolloutCwd, rolloutThreadId } from '../codex/rollout-watch'

const COMPRESSED_ROLLOUT = /^rollout-.+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jsonl\.zst$/
const HEAD_BYTES = 64 * 1024
const NEWLINE = 0x0a

/** Codex keeps recent rollouts as .jsonl and compresses older ones to .jsonl.zst. */
export function isRolloutFile(name: string): boolean {
  return rolloutThreadId(name) !== undefined || COMPRESSED_ROLLOUT.test(basename(name))
}

export async function rolloutFileCwd(file: string): Promise<string | undefined> {
  if (!COMPRESSED_ROLLOUT.test(basename(file))) return rolloutCwd(file)
  const first = await compressedFirstLine(file)
  const cwd = first === undefined ? undefined : /"cwd":("(?:[^"\\]|\\.)*")/.exec(first)?.[1]
  if (cwd === undefined) return undefined
  const path = JSON.parse(cwd) as string
  return realpath(path).catch(() => path)
}

export function compressedFirstLine(file: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const source = createReadStream(file)
    const unzip = createZstdDecompress()
    const chunks: Buffer[] = []
    let size = 0
    let done = false
    const finish = (line: string | undefined): void => {
      if (done) return
      done = true
      source.destroy()
      unzip.destroy()
      resolve(line)
    }
    const head = (): string => Buffer.concat(chunks, size).toString('utf8')
    unzip.on('data', (chunk: Buffer) => {
      const nl = chunk.indexOf(NEWLINE)
      chunks.push(nl < 0 ? chunk : chunk.subarray(0, nl))
      size += nl < 0 ? chunk.length : nl
      if (nl >= 0 || size >= HEAD_BYTES) finish(head())
    })
    unzip.on('end', () => finish(size ? head() : undefined))
    unzip.on('error', () => finish(undefined))
    source.on('error', () => finish(undefined))
    source.pipe(unzip)
  })
}
