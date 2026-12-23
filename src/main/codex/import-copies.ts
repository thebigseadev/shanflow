// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename } from 'node:path'
import { logger } from '../platform/logger'
import { IMPORTED_TURN } from './carry-fold'
import { pooled } from './pooled'
import type { Thread } from './server/protocol/v2/Thread'
import type { RpcConnection } from './server/rpc'

const PAGE = 100
const log = logger('codex/import-copies')

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export class ImportCopies {
  private readonly checked = new Map<string, { updatedAt: number; untouched: boolean }>()

  public async originals(rpc: RpcConnection, threads: readonly Thread[]): Promise<Map<string, string>> {
    if (!threads.length) return new Map()
    const imported = await importedFrom(rpc)
    const candidates = threads.filter((t) => imported.has(t.id))
    const read = await pooled(candidates, async (t) => ((await this.untouched(rpc, t)) ? [[t.id, imported.get(t.id)!] as const] : []))
    return new Map(read.flat())
  }

  private async untouched(rpc: RpcConnection, { id, updatedAt }: Thread): Promise<boolean> {
    const known = this.checked.get(id)
    if (known?.updatedAt === updatedAt) return known.untouched
    try {
      const untouched = await onlyImportedTurns(rpc, id)
      this.checked.set(id, { updatedAt, untouched })
      return untouched
    } catch (err) {
      log.warn(`turns of an imported thread unread: ${errorText(err)}`)
      return false
    }
  }
}

async function importedFrom(rpc: RpcConnection): Promise<Map<string, string>> {
  const sources = new Map<string, string>()
  try {
    const { data } = await rpc.request('externalAgentConfig/import/readHistories', undefined)
    for (const { itemType, source, target } of data.flatMap((h) => h.successes))
      if (itemType === 'SESSIONS' && source && target) sources.set(target, basename(source, '.jsonl'))
  } catch (err) {
    log.warn(`import record unread: ${errorText(err)}`)
  }
  return sources
}

async function onlyImportedTurns(rpc: RpcConnection, threadId: string): Promise<boolean> {
  let cursor: string | null = null
  do {
    const page: { data: Array<{ id: string }>; nextCursor: string | null } = await rpc.request('thread/turns/list', { threadId, cursor, limit: PAGE, itemsView: 'notLoaded' })
    if (page.data.some((turn) => !turn.id.startsWith(IMPORTED_TURN))) return false
    cursor = page.data.length ? page.nextCursor : null
  } while (cursor !== null)
  return true
}
