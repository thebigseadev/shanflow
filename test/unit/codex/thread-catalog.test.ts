import { describe, expect, it } from 'vitest'
import { CodexThreadCatalog } from '../../../src/main/codex/thread-catalog'
import type { RpcConnection } from '../../../src/main/codex/server/rpc'

const IMPORTED_AT_S = 1_796_875_152
const claudeFile = 'C:\\Users\\dev\\.claude\\projects\\D--w\\aaaa.jsonl'

function thread(id: string, updatedAt: number) {
  return {
    id,
    ephemeral: false,
    parentThreadId: null,
    source: 'vscode',
    name: null,
    preview: `thread ${id}`,
    createdAt: updatedAt,
    updatedAt,
    model: null
  }
}

const latestTurn: Record<string, string> = { copy: 'external-import-turn-3', continued: '019e-own-turn', real: '019e-own-turn' }

function rpc(threads: unknown[], histories: unknown | Error): RpcConnection {
  return {
    request: async (method: string, params: { threadId?: string }) => {
      if (method === 'thread/list') return { data: threads, nextCursor: null }
      if (method === 'thread/turns/list') return { data: [{ id: latestTurn[params.threadId ?? ''] }], nextCursor: null }
      if (method === 'externalAgentConfig/import/readHistories') {
        if (histories instanceof Error) throw histories
        return histories
      }
      throw new Error(`unexpected ${method}`)
    }
  } as unknown as RpcConnection
}

const histories = {
  connectors: [],
  data: [
    {
      importId: 'i1',
      providerId: null,
      completedAtMs: IMPORTED_AT_S * 1000,
      failures: [],
      successes: [
        { itemType: 'SESSIONS', cwd: 'D:/w', source: `\\\\?\\${claudeFile}`, target: 'copy', title: 'Plan' },
        { itemType: 'SESSIONS', cwd: 'D:/w', source: claudeFile, target: 'continued', title: 'Plan' },
        { itemType: 'SKILLS', cwd: null, source: 'x', target: 'real', title: null }
      ]
    }
  ]
}

const threads = [thread('copy', IMPORTED_AT_S + 86_400), thread('continued', IMPORTED_AT_S + 3600), thread('real', IMPORTED_AT_S)]

describe('CodexThreadCatalog copies of Claude sessions', () => {
  it('flags imports with no Codex turn of their own whose Claude file is still there', async () => {
    const seen: string[] = []
    const catalog = new CodexThreadCatalog(
      () => rpc(threads, histories),
      async (p) => {
        seen.push(p)
        return p === claudeFile
      }
    )
    const listed = await catalog.list('D:/w', { mayStart: false })
    expect(listed?.map((s) => [s.agentSessionId, s.copyOfClaude === true])).toEqual([
      ['codex:copy', true],
      ['codex:continued', false],
      ['codex:real', false]
    ])
    expect(seen).toEqual([claudeFile, claudeFile])
  })

  it('keeps the copy when the Claude file is gone', async () => {
    const catalog = new CodexThreadCatalog(() => rpc(threads, histories), async () => false)
    const listed = await catalog.list('D:/w', { mayStart: false })
    expect(listed?.some((s) => s.copyOfClaude)).toBe(false)
  })

  it('lists every thread when Codex cannot report its imports', async () => {
    const catalog = new CodexThreadCatalog(() => rpc(threads, new Error('method not found')), async () => true)
    const listed = await catalog.list('D:/w', { mayStart: false })
    expect(listed).toHaveLength(3)
    expect(listed?.some((s) => s.copyOfClaude)).toBe(false)
  })
})
