import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { antigravityHistory } from '../../../src/main/history/antigravity-history'
import { scanHistoryCatalog } from '../../../src/main/history/history-catalog'
import { agyFolderOf } from '../../../src/main/antigravity/local/summaries'
import { samePath } from '../../../src/main/platform/path-key'
import { makeFolder, sandbox, writeClaudeSession, type Sandbox } from './fixtures'

let sb: Sandbox
beforeEach(() => {
  sb = sandbox()
})
afterEach(() => sb.cleanup())

interface Conv {
  id?: string
  uri: string
  at?: string
  depth?: number
  parent?: string
  steps?: number
}

function agyStore(name: string, convs: Conv[]): string {
  const dir = join(sb.root, name)
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'conversation_summaries.db'))
  db.exec(`create table conversation_summaries (conversation_id text primary key, title text, preview text,
    workspace_uris text, last_modified_time text, parent_conversation_id text, nesting_depth integer, step_count integer)`)
  const put = db.prepare('insert into conversation_summaries values (?, ?, ?, ?, ?, ?, ?, ?)')
  for (const c of convs)
    put.run(c.id ?? randomUUID(), 't', 'p', JSON.stringify([c.uri]), c.at ?? '2026-12-01 10:00:00.000000', c.parent ?? '', c.depth ?? 0, c.steps ?? 3)
  db.close()
  return dir
}

const uri = (folder: string): string => pathToFileURL(folder).href

describe('Antigravity history', () => {
  it('A1 counts top-level conversations per folder across the desktop and CLI stores', () => {
    const a = makeFolder(sb, 'alpha')
    const b = makeFolder(sb, 'beta')
    const shared = randomUUID()
    const desktop = agyStore('desktop', [
      { uri: uri(a), at: '2026-12-10 08:00:00.000000' },
      { uri: uri(a), id: shared },
      { uri: uri(a), depth: 1, parent: 'x' },
      { uri: uri(a), steps: 0 },
      { uri: 'untitled:scratch' }
    ])
    const cli = agyStore('cli', [{ uri: uri(b) }, { uri: uri(a), id: shared }])
    const found = antigravityHistory([desktop, cli, join(sb.root, 'no-such-store')])
    const alpha = found.find((f) => samePath(f.cwd, a))!
    expect(alpha.count).toBe(2)
    expect(alpha.newest).toBe(Date.parse('2026-12-10T08:00:00.000'))
    expect(found.find((f) => samePath(f.cwd, b))?.count).toBe(1)
    expect(found).toHaveLength(2)
  })

  it.runIf(process.platform === 'win32')('A2 reads folder URIs with an encoded drive and backslashes', () => {
    const a = makeFolder(sb, 'encoded dir')
    expect(agyFolderOf(JSON.stringify([`file:///${encodeURIComponent(a)}`]))).toBe(a)
    expect(agyFolderOf(JSON.stringify(['file:///%E0%A4%A']))).toBeUndefined()
    expect(agyFolderOf('not json')).toBeUndefined()
  })

  it('A3 offers folders known only to Antigravity, merged with other engines', async () => {
    const both = makeFolder(sb, 'both')
    const onlyAgy = makeFolder(sb, 'only-agy')
    writeClaudeSession(sb, both)
    const store = agyStore('desktop', [{ uri: uri(both) }, { uri: uri(onlyAgy) }, { uri: uri(onlyAgy) }])
    const found = await scanHistoryCatalog({
      claudeProjectsRoot: join(sb.claudeHome, 'projects'),
      codexSessionsRoot: join(sb.codexHome, 'sessions'),
      antigravityDataDirs: [store],
      isAdded: () => false,
      dismissed: []
    })
    expect(found.find((x) => samePath(x.path, both))).toMatchObject({ engines: ['claude', 'antigravity'], sessionCount: 2 })
    expect(found.find((x) => samePath(x.path, onlyAgy))).toMatchObject({ engines: ['antigravity'], sessionCount: 2, exists: true })
  })
})
