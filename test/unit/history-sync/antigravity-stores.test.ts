import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AgyImports } from '../../../src/main/antigravity/acp/agy-imports'
import { agyHistoryDirs, conversationFile, findConversationFile } from '../../../src/main/antigravity/local/agy-data'
import { AgySummaries } from '../../../src/main/antigravity/local/summaries'
import { makeFolder, sandbox, type Sandbox } from './fixtures'

let sb: Sandbox
beforeEach(() => {
  sb = sandbox()
})
afterEach(() => sb.cleanup())

function store(name: string, convs: Array<{ id: string; folder: string; title: string; file?: boolean }>): string {
  const dir = join(sb.root, name)
  mkdirSync(join(dir, 'conversations'), { recursive: true })
  const db = new DatabaseSync(join(dir, 'conversation_summaries.db'))
  db.exec(`create table conversation_summaries (conversation_id text primary key, title text, preview text,
    workspace_uris text, last_modified_time text, parent_conversation_id text, nesting_depth integer, step_count integer)`)
  const put = db.prepare('insert into conversation_summaries values (?, ?, ?, ?, ?, ?, ?, ?)')
  for (const c of convs) {
    put.run(c.id, c.title, '', JSON.stringify([pathToFileURL(c.folder).href]), '2026-12-01 10:00:00.000000', '', 0, 2)
    if (c.file !== false) writeFileSync(conversationFile(dir, c.id), '')
  }
  db.close()
  return dir
}

function imports(dirs: string[]): AgyImports {
  return new AgyImports({
    dataDirs: () => dirs,
    summaries: new AgySummaries(() => dirs),
    own: { has: () => false } as never,
    record: { has: () => false } as never,
    ledgers: {} as never
  })
}

describe('Antigravity desktop and CLI stores', () => {
  it('D1 lists the CLI and the desktop app folders, or only the dev override', () => {
    const home = join(sb.root, 'home')
    expect(agyHistoryDirs(home, {}, false)).toEqual([join(home, '.gemini', 'antigravity-cli'), join(home, '.gemini', 'antigravity')])
    expect(agyHistoryDirs(home, { CCUI_AGY_DATA: 'X:/agy' }, true)).toEqual(['X:/agy'])
    expect(agyHistoryDirs(home, { CCUI_AGY_DATA: 'X:/agy' }, false)).toHaveLength(2)
  })

  it('D2 merges summaries from both stores, the CLI copy winning on a shared id', () => {
    const a = makeFolder(sb, 'a')
    const shared = randomUUID()
    const cli = store('cli', [{ id: shared, folder: a, title: 'from cli' }])
    const desktop = store('desktop', [
      { id: shared, folder: a, title: 'from desktop' },
      { id: randomUUID(), folder: a, title: 'desktop only' }
    ])
    const all = new AgySummaries(() => [cli, desktop]).all()
    expect(all.map((s) => s.title).sort()).toEqual(['desktop only', 'from cli'])
  })

  it('D3 finds a conversation file in whichever store has it', () => {
    const id = randomUUID()
    const cli = store('cli', [])
    const desktop = store('desktop', [{ id, folder: makeFolder(sb, 'a'), title: 't' }])
    expect(findConversationFile([cli, desktop], id)).toBe(conversationFile(desktop, id))
    expect(findConversationFile([cli, desktop], randomUUID())).toBeUndefined()
  })

  it('D4 offers and opens conversations that only the desktop app has', () => {
    const folder = makeFolder(sb, 'desktop-project')
    const id = randomUUID()
    const missing = randomUUID()
    const cli = store('cli', [])
    const desktop = store('desktop', [
      { id, folder, title: 'Desktop chat' },
      { id: missing, folder, title: 'No file', file: false }
    ])
    const found = imports([cli, desktop]).discover(folder)
    expect(found.map((s) => s.title).sort()).toEqual(['Desktop chat', 'No file'])
    const cid = (agyId: string): string => found.find((s) => s.agentSessionId.includes(agyId.replace(/-/g, '')))!.agentSessionId.replace(/^agy:/, '')
    expect(imports([cli, desktop]).pending(cid(id))).toBe(id)
    expect(imports([cli, desktop]).pending(cid(missing))).toBeUndefined()
    expect(imports([cli]).discover(folder)).toEqual([])
  })
})
