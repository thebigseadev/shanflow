// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { realpath } from 'node:fs/promises'
import { codexAgentSessionId, codexModelId } from '@shared/codex'
import type { ExternalSession } from '../ports'
import { ImportCopies } from './import-copies'
import type { Thread } from './server/protocol/v2/Thread'
import type { ThreadListResponse } from './server/protocol/v2/ThreadListResponse'
import type { RpcConnection } from './server/rpc'

export type CatalogReach = (mayStart: boolean) => RpcConnection | undefined | Promise<RpcConnection>

const PAGE = 100
const TITLE_CHARS = 60

export class CodexThreadCatalog {
  private readonly copies = new ImportCopies()

  public constructor(private readonly reach: CatalogReach) {}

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
    const listed = threads.filter(isTopLevel)
    const originals = await this.copies.originals(rpc, listed)
    return listed.map((t) => toExternal(t, originals.get(t.id)))
  }
}

function isTopLevel(t: Thread): boolean {
  return !t.ephemeral && t.parentThreadId === null && !(typeof t.source === 'object' && 'subAgent' in t.source)
}

function toExternal(t: Thread, importedFrom: string | undefined): ExternalSession {
  return {
    agentSessionId: codexAgentSessionId(t.id),
    title: t.name ?? t.preview.slice(0, TITLE_CHARS),
    createdAt: t.createdAt * 1000,
    lastActiveAt: t.updatedAt * 1000,
    renamed: t.name !== null,
    engine: 'codex',
    ...(t.model !== null && { model: codexModelId(t.model) }),
    ...(importedFrom && { importedFrom })
  }
}
