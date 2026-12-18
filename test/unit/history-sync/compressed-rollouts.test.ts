import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { compressedFirstLine, isRolloutFile, rolloutFileCwd } from '../../../src/main/history/codex-rollout-head'
import { scanHistoryCatalog } from '../../../src/main/history/history-catalog'
import { samePath } from '../../../src/main/platform/path-key'
import { makeFolder, sandbox, writeCodexRollout, type Sandbox } from './fixtures'

let sb: Sandbox
beforeEach(() => {
  sb = sandbox()
})
afterEach(() => sb.cleanup())

function writeCompressedRollout(cwd: string, opts: { day?: string; body?: string; raw?: Buffer } = {}): string {
  const id = randomUUID()
  const [y, m, d] = (opts.day ?? '2025-11-25').split('-') as [string, string, string]
  const dir = join(sb.codexHome, 'sessions', y, m, d)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `rollout-${y}-${m}-${d}T08-31-52-${id}.jsonl.zst`)
  const text = JSON.stringify({ type: 'session_meta', payload: { id, cwd } }) + '\n' + (opts.body ?? '')
  writeFileSync(file, opts.raw ?? zstdCompressSync(Buffer.from(text)))
  return file
}

describe('compressed Codex rollouts', () => {
  it('recognises both rollout file names', () => {
    expect(isRolloutFile(`rollout-2025-11-25T08-31-52-${randomUUID()}.jsonl`)).toBe(true)
    expect(isRolloutFile(`rollout-2025-11-25T08-31-52-${randomUUID()}.jsonl.zst`)).toBe(true)
    expect(isRolloutFile(`notes-${randomUUID()}.jsonl.zst`)).toBe(false)
  })

  it('reads the working folder from the first line only', async () => {
    const folder = makeFolder(sb, 'dms')
    const tail = Array.from({ length: 5000 }, (_, i) => JSON.stringify({ type: 'event_msg', i, cwd: 'D:/elsewhere' })).join('\n')
    const file = writeCompressedRollout(folder, { body: tail })
    expect(samePath((await rolloutFileCwd(file))!, folder)).toBe(true)
    expect(await compressedFirstLine(file)).toContain('session_meta')
  })

  it('returns nothing for a damaged file', async () => {
    const file = writeCompressedRollout('D:/x', { raw: Buffer.from('not zstd at all') })
    expect(await rolloutFileCwd(file)).toBeUndefined()
  })

  it('offers projects whose Codex history is only in compressed rollouts', async () => {
    const live = makeFolder(sb, 'live')
    const old = makeFolder(sb, 'old-project')
    writeCodexRollout(sb, live)
    writeCompressedRollout(old)
    writeCompressedRollout(old, { day: '2026-04-02' })
    writeCompressedRollout('D:/folder-that-was-deleted')
    writeCompressedRollout(old, { raw: Buffer.from('broken') })

    const found = await scanHistoryCatalog({
      claudeProjectsRoot: join(sb.claudeHome, 'projects'),
      codexSessionsRoot: join(sb.codexHome, 'sessions'),
      isAdded: () => false,
      dismissed: []
    })
    const byPath = (p: string) => found.find((x) => samePath(x.path, p))
    expect(found).toHaveLength(3)
    expect(byPath(old)).toMatchObject({ engines: ['codex'], sessionCount: 2, exists: true })
    expect(byPath(live)).toMatchObject({ engines: ['codex'], sessionCount: 1, exists: true })
    expect(found.filter((x) => !x.exists).map((x) => x.name)).toEqual(['folder-that-was-deleted'])
  })
})
