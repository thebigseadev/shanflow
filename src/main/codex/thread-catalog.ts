// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { access, realpath } from 'node:fs/promises'
import { codexAgentSessionId, codexModelId } from '@shared/codex'
import type { ExternalSession } from '../ports'
import type { ExternalAgentConfigImportHistoriesReadResponse as ImportHistories } from './server/protocol/v2/ExternalAgentConfigImportHistoriesReadResponse'
import type { Thread } from './server/protocol/v2/Thread'
import type { ThreadListResponse } from './server/protocol/v2/ThreadListResponse'
import type { RpcConnection } from './server/rpc'

export type CatalogReach = (mayStart: boolean) => RpcConnection | undefined | Promise<RpcConnection>

const PAGE = 100
const TITLE_CHARS = 60
const MAX_IMPORTS = 2000
const IMPORTED_TURN = 'external-import-turn-'
const VERBATIM_PATH = /^\\\\\?\\/

export interface ClaudeImport {
  source: string
}

export type SourceExists = (path: string) => Promise<boolean>

const onDisk: SourceExists = (path) =>
  access(path).then(
    () => true,
    () => false
  )

export class CodexThreadCatalog {
  public constructor(
    private readonly reach: CatalogReach,
    private readonly exists: SourceExists = onDisk
  ) {}

  public async list(projectPath: string, opts: { mayStart: boolean }): Promise<ExternalSession[] | null> {
    const rpc = await this.reach(opts.mayStart)
    if (!rpc) return null
    const cwd = [...new Set([projectPath, await realpath(projectPath).catch(() => projectPath)])]
    const threads: Thread[] = []
    let cursor: string | null = null
    do {
      const page: ThreadListResponse = await rpc.request('thread/list', { cwd, sourceKinds: [], archived: false, limit: PAGE, cursor })
      threads.push(...page.data)
      cursor = page.data.length ? page.nextCursor : null
    } while (cursor !== null)
    const top = threads.filter(isTopLevel)
    const imports = top.length ? await claudeImports(rpc) : new Map<string, ClaudeImport>()
    return Promise.all(top.map(async (t) => ({ ...toExternal(t), ...((await this.isCopy(rpc, t, imports.get(t.id))) && { copyOfClaude: true }) })))
  }

  private async isCopy(rpc: RpcConnection, t: Thread, from: ClaudeImport | undefined): Promise<boolean> {
    if (!from || !(await this.exists(from.source.replace(VERBATIM_PATH, '')))) return false
    return onlyImportedTurns(rpc, t.id)
  }
}

export async function claudeImports(rpc: RpcConnection): Promise<Map<string, ClaudeImport>> {
  const read = await rpc.request('externalAgentConfig/import/readHistories', undefined).catch(() => undefined)
  return claudeImportsOf(read)
}

export function claudeImportsOf(read: ImportHistories | undefined): Map<string, ClaudeImport> {
  const out = new Map<string, ClaudeImport>()
  for (const history of read?.data ?? []) {
    for (const s of history.successes) {
      if (out.size >= MAX_IMPORTS) return out
      if (s.itemType !== 'SESSIONS' || !s.target || !s.source) continue
      out.set(s.target, { source: s.source })
    }
  }
  return out
}

async function onlyImportedTurns(rpc: RpcConnection, threadId: string): Promise<boolean> {
  const latest = await rpc
    .request('thread/turns/list', { threadId, itemsView: 'notLoaded', sortDirection: 'desc', limit: 1 })
    .catch(() => undefined)
  const id = latest?.data[0]?.id
  return id !== undefined && id.startsWith(IMPORTED_TURN)
}

function isTopLevel(t: Thread): boolean {
  return !t.ephemeral && t.parentThreadId === null && !(typeof t.source === 'object' && 'subAgent' in t.source)
}

function toExternal(t: Thread): ExternalSession {
  return {
    agentSessionId: codexAgentSessionId(t.id),
    title: t.name ?? t.preview.slice(0, TITLE_CHARS),
    createdAt: t.createdAt * 1000,
    lastActiveAt: t.updatedAt * 1000,
    renamed: t.name !== null,
    engine: 'codex',
    ...(t.model !== null && { model: codexModelId(t.model) })
  }
}
