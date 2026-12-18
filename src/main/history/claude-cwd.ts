// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { open } from 'node:fs/promises'

export const CWD_HEAD_BYTES = 64 * 1024

const CWD_FIELD = /"cwd"\s*:/

function cwdOf(line: string): string | undefined {
  if (!CWD_FIELD.test(line)) return undefined
  try {
    const cwd: unknown = (JSON.parse(line) as { cwd?: unknown }).cwd
    return typeof cwd === 'string' && cwd.length > 0 ? cwd : undefined
  } catch {
    return undefined
  }
}

export async function claudeTranscriptCwd(file: string): Promise<string | undefined> {
  const fd = await open(file, 'r').catch(() => undefined)
  if (!fd) return undefined
  try {
    const { buffer, bytesRead } = await fd.read(Buffer.alloc(CWD_HEAD_BYTES), 0, CWD_HEAD_BYTES, 0)
    const lines = buffer.toString('utf8', 0, bytesRead).split('\n')
    if (bytesRead === CWD_HEAD_BYTES) lines.pop()
    for (const line of lines) {
      const cwd = cwdOf(line)
      if (cwd !== undefined) return cwd
    }
    return undefined
  } catch {
    return undefined
  } finally {
    await fd.close()
  }
}
