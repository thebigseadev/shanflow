import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scanHistoryCatalog, type CatalogOptions } from '../../../src/main/history/history-catalog'
import { samePath } from '../../../src/main/platform/path-key'
import { claudeLines, makeFolder, sandbox, writeClaudeSession, writeCodexRollout, type Sandbox } from './fixtures'

let sb: Sandbox
beforeEach(() => {
  sb = sandbox()
})
afterEach(() => sb.cleanup())

const opts = (over: Partial<CatalogOptions> = {}): CatalogOptions => ({
  claudeProjectsRoot: join(sb.claudeHome, 'projects'),
  codexSessionsRoot: join(sb.codexHome, 'sessions'),
  isAdded: () => false,
  dismissed: [],
  ...over
})

describe('scanHistoryCatalog', () => {
  it('C1 merges Claude and Codex history of the same folder', async () => {
    const a = makeFolder(sb, 'alpha')
    const b = makeFolder(sb, 'beta')
    const c = makeFolder(sb, 'gamma')
    writeClaudeSession(sb, a)
    writeClaudeSession(sb, a)
    writeClaudeSession(sb, b)
    writeClaudeSession(sb, c)
    writeCodexRollout(sb, a)
    writeCodexRollout(sb, a, { day: '2026-11-02' })

    const found = await scanHistoryCatalog(opts())
    expect(found).toHaveLength(3)
    const alpha = found.find((x) => samePath(x.path, a))!
    expect(alpha.engines).toEqual(['claude', 'codex'])
    expect(alpha.sessionCount).toBe(4)
    expect(alpha.name).toBe('alpha')
    expect(alpha.exists).toBe(true)
  })

  it('C2 takes the path from cwd, not from the lossy folder name', async () => {
    const real = makeFolder(sb, 'AnThanh-dự-án')
    writeClaudeSession(sb, real, { dirName: 'some-unrelated-name' })
    const [only] = await scanHistoryCatalog(opts())
    expect(only && samePath(only.path, real)).toBe(true)
  })

  it.runIf(process.platform === 'win32')('C3 merges paths that differ only by case on Windows', async () => {
    const p = makeFolder(sb, 'CaseDir')
    writeClaudeSession(sb, p, { dirName: 'x1' })
    writeClaudeSession(sb, p.toLowerCase(), { dirName: 'x2' })
    expect(await scanHistoryCatalog(opts())).toHaveLength(1)
  })

  it('C4 marks folders that no longer exist', async () => {
    const gone = makeFolder(sb, 'gone')
    writeClaudeSession(sb, gone)
    rmSync(gone, { recursive: true })
    const [only] = await scanHistoryCatalog(opts())
    expect(only?.exists).toBe(false)
  })

  it('C5 ignores folders holding only sub-agent or empty transcripts', async () => {
    const p = makeFolder(sb, 'subs')
    writeClaudeSession(sb, p, { id: 'agent-abc' })
    const dir = join(sb.claudeHome, 'projects', 'empty-one')
    mkdirSync(dir)
    writeFileSync(join(dir, 'e.jsonl'), '')
    expect(await scanHistoryCatalog(opts())).toEqual([])
  })

  it('C6 caps the number of Claude folders read, newest first', async () => {
    const now = Date.now()
    for (let i = 0; i < 12; i++) writeClaudeSession(sb, makeFolder(sb, `p${i}`), { mtimeMs: now - i * 60_000 })
    const found = await scanHistoryCatalog(opts({ maxDirs: 5 }))
    expect(found).toHaveLength(5)
    expect(found.map((x) => x.name).sort()).toEqual(['p0', 'p1', 'p2', 'p3', 'p4'])
  })

  it('C7 returns nothing when no history folders exist', async () => {
    sb.cleanup()
    expect(await scanHistoryCatalog(opts())).toEqual([])
  })

  it('C8 flags folders already listed as projects', async () => {
    const p = makeFolder(sb, 'listed')
    writeClaudeSession(sb, p)
    const [only] = await scanHistoryCatalog(opts({ isAdded: (x) => samePath(x, p) }))
    expect(only?.alreadyAdded).toBe(true)
  })

  it('C9 leaves out dismissed folders', async () => {
    const p = makeFolder(sb, 'dismissed')
    const q = makeFolder(sb, 'kept')
    writeClaudeSession(sb, p)
    writeClaudeSession(sb, q)
    const found = await scanHistoryCatalog(opts({ dismissed: [p] }))
    expect(found.map((x) => x.name)).toEqual(['kept'])
  })

  it('leaves out folders inside an excluded root', async () => {
    const p = makeFolder(sb, 'scratch')
    writeClaudeSession(sb, p)
    expect(await scanHistoryCatalog(opts({ excludeWithin: [sb.work] }))).toEqual([])
  })

  it('sorts by most recent activity and keeps a transcript without cwd out', async () => {
    const now = Date.now()
    const old = makeFolder(sb, 'old')
    const fresh = makeFolder(sb, 'fresh')
    writeClaudeSession(sb, old, { mtimeMs: now - 86_400_000 })
    writeClaudeSession(sb, fresh, { mtimeMs: now })
    writeClaudeSession(sb, fresh, { dirName: 'nocwd', lines: [JSON.stringify({ type: 'user', message: 'hi' })] })
    const found = await scanHistoryCatalog(opts())
    expect(found.map((x) => x.name)).toEqual(['fresh', 'old'])
  })

  it('C10 never returns two candidates for the same path', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.record({ folder: fc.integer({ min: 0, max: 4 }), codex: fc.boolean(), dir: fc.integer({ min: 0, max: 6 }) }), {
          minLength: 1,
          maxLength: 12
        }),
        async (entries) => {
          const local = sandbox()
          try {
            for (const e of entries) {
              const p = makeFolder(local, `f${e.folder}`)
              if (e.codex) writeCodexRollout(local, p)
              else writeClaudeSession(local, p, { dirName: `d${e.dir}`, lines: claudeLines(p, 'x') })
            }
            const found = await scanHistoryCatalog({
              claudeProjectsRoot: join(local.claudeHome, 'projects'),
              codexSessionsRoot: join(local.codexHome, 'sessions'),
              isAdded: () => false,
              dismissed: []
            })
            for (let i = 0; i < found.length; i++)
              for (let j = i + 1; j < found.length; j++) expect(samePath(found[i]!.path, found[j]!.path)).toBe(false)
          } finally {
            local.cleanup()
          }
        }
      ),
      { numRuns: 25 }
    )
  })
})
