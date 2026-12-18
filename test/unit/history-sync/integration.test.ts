import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scanHistoryCatalog } from '../../../src/main/history/history-catalog'
import { discoverSessions } from '../../../src/main/history/transcripts'
import { claudeLines, makeFolder, sandbox, writeClaudeSession, type Sandbox } from './fixtures'

let sb: Sandbox
let saved: string | undefined
beforeEach(() => {
  sb = sandbox()
  saved = process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR = sb.claudeHome
})
afterEach(() => {
  if (saved === undefined) delete process.env.CLAUDE_CONFIG_DIR
  else process.env.CLAUDE_CONFIG_DIR = saved
  sb.cleanup()
})

const catalog = () =>
  scanHistoryCatalog({
    claudeProjectsRoot: join(sb.claudeHome, 'projects'),
    codexSessionsRoot: join(sb.codexHome, 'sessions'),
    isAdded: () => false,
    dismissed: []
  })

describe('catalog -> session discovery', () => {
  it('I1 every session of a found folder is discovered with its title', async () => {
    const a = makeFolder(sb, 'shop-api')
    const b = makeFolder(sb, 'Dự án mới')
    const prompts = ['Add rate limiting', 'Fix the cart total', 'Write tests']
    for (const folder of [a, b])
      for (const prompt of prompts) {
        const id = randomUUID()
        writeClaudeSession(sb, folder, { id, lines: claudeLines(folder, id, prompt) })
      }

    const found = await catalog()
    expect(found.map((c) => c.sessionCount)).toEqual([3, 3])
    for (const c of found) expect(discoverSessions(c.path).map((s) => s.title).sort()).toEqual([...prompts].sort())
  })

  it('I2 a transcript with no conversation is counted but not imported as a session', async () => {
    const a = makeFolder(sb, 'quiet')
    const id = 'f6b1c7a2-0000-4000-8000-000000000001'
    writeClaudeSession(sb, a, { id, lines: [JSON.stringify({ type: 'queue-operation', cwd: a, sessionId: id })] })
    writeClaudeSession(sb, a)
    const [only] = await catalog()
    expect(only?.sessionCount).toBe(2)
    expect(discoverSessions(only!.path)).toHaveLength(1)
  })
})
