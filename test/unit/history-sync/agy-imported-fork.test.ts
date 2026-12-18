import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { agyAgentSessionId } from '../../../src/shared/antigravity'
import { AcpHandoffs } from '../../../src/main/antigravity/acp/handoff'
import { AcpRecordStore } from '../../../src/main/antigravity/acp/record'
import { AgyImports, importedCid } from '../../../src/main/antigravity/acp/agy-imports'
import { HistoryCache } from '../../../src/main/antigravity/history-cache'
import { PromptLedgers } from '../../../src/main/antigravity/ledger'
import { TurnRecords } from '../../../src/main/antigravity/turn-records'
import { conversationFile } from '../../../src/main/antigravity/local/agy-data'
import { AgySummaries } from '../../../src/main/antigravity/local/summaries'
import { makeFolder, sandbox, type Sandbox } from './fixtures'

let sb: Sandbox
beforeEach(() => {
  sb = sandbox()
})
afterEach(() => sb.cleanup())

const USER_INPUT = 14
const MODEL_RESPONSE = 15

function field(n: number, body: Uint8Array): Uint8Array {
  const tag: number[] = []
  for (let v = (n << 3) | 2; ; v >>>= 7) {
    if (v < 0x80) {
      tag.push(v)
      break
    }
    tag.push((v & 0x7f) | 0x80)
  }
  return Uint8Array.from([...tag, body.length, ...body])
}

const text = (s: string): Uint8Array => new TextEncoder().encode(s)
const userStep = (s: string): Uint8Array => field(19, field(2, text(s)))
const modelStep = (s: string): Uint8Array => field(20, field(1, text(s)))

function desktopStore(agyId: string, folder: string): string {
  const dir = join(sb.root, 'desktop')
  mkdirSync(join(dir, 'conversations'), { recursive: true })
  const sum = new DatabaseSync(join(dir, 'conversation_summaries.db'))
  sum.exec(`create table conversation_summaries (conversation_id text primary key, title text, preview text,
    workspace_uris text, last_modified_time text, parent_conversation_id text, nesting_depth integer, step_count integer)`)
  sum.prepare('insert into conversation_summaries values (?, ?, ?, ?, ?, ?, ?, ?)').run(agyId, 'Desktop chat', '', JSON.stringify([pathToFileURL(folder).href]), '2026-12-01 10:00:00.000000', '', 0, 4)
  sum.close()
  const conv = new DatabaseSync(conversationFile(dir, agyId))
  conv.exec('create table steps (idx integer, step_type integer, status integer, step_payload blob, error_details blob)')
  const put = conv.prepare('insert into steps values (?, ?, 3, ?, null)')
  put.run(0, USER_INPUT, userStep('first question'))
  put.run(1, MODEL_RESPONSE, modelStep('first answer'))
  put.run(2, USER_INPUT, userStep('second question'))
  put.run(3, MODEL_RESPONSE, modelStep('second answer'))
  conv.close()
  return dir
}

describe('forking an imported Antigravity conversation', () => {
  it('F1 carries the imported history into the fork instead of starting empty', async () => {
    const folder = makeFolder(sb, 'project')
    const agyId = randomUUID()
    const dirs = [desktopStore(agyId, folder)]
    const saveDir = join(sb.root, 'shanflow-agy')
    const record = new AcpRecordStore(() => saveDir)
    const ledgers = new PromptLedgers(saveDir)
    const imports = new AgyImports({ dataDirs: () => dirs, summaries: new AgySummaries(() => dirs), own: { has: () => false } as never, record, ledgers })
    const handoffs = new AcpHandoffs({
      cache: new HistoryCache(),
      record,
      ledgers,
      records: new TurnRecords(() => saveDir),
      saveDir: () => saveDir,
      history: async () => [],
      adopt: (cid) => imports.adopt(cid)
    })
    const cid = importedCid(agyId)
    expect(imports.pending(cid)).toBe(agyId)

    const fate = await handoffs.forkBefore(agyAgentSessionId(cid), undefined)

    expect(fate.kind).toBe('forked')
    const forked = fate.kind === 'forked' ? fate.agentSessionId : ''
    const texts = record.load(forked.replace(/^agy:/, '')).steps.map((s) => s.text)
    expect(texts).toEqual(['first question', 'first answer', 'second question', 'second answer'])
    expect(imports.pending(cid)).toBeUndefined()
  })
})
