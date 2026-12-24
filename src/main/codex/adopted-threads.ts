// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../platform/logger'
import { adoptedGuidance } from './developer-instructions'
import type { AppToolFlags } from './mcp/thread-mcp-config'
import type { RpcConnection } from './server/rpc'

export interface GuidedThreads {
  has(threadId: string): boolean
  add(threadId: string): void
  delete(threadId: string): void
}

export const folderKey = (threadId: string): string => `${threadId}#folder`

const developerItem = (text: string) => ({
  type: 'message',
  role: 'developer',
  content: [{ type: 'input_text', text }]
})

const log = logger('codex/adopted')

export class AdoptedThreads {
  public constructor(private readonly guided: GuidedThreads) {}

  public guide(rpc: RpcConnection, threadId: string, flags: AppToolFlags = {}): Promise<void> {
    return this.once(rpc, { threadId, key: threadId, text: adoptedGuidance(flags), what: "the app's guidance" })
  }

  public tellFolder(rpc: RpcConnection, threadId: string, note: string): Promise<void> {
    return this.once(rpc, { threadId, key: folderKey(threadId), text: note, what: 'the forked-folder note' })
  }

  private async once(rpc: RpcConnection, { threadId, key, text, what }: { threadId: string; key: string; text: string; what: string }): Promise<void> {
    if (this.guided.has(key)) return
    try {
      await rpc.request('thread/inject_items', { threadId, items: [developerItem(text)] })
      this.guided.add(key)
      log.info(`thread ${threadId}: ${what} is now in its history`)
    } catch (err) {
      log.warn(`thread ${threadId}: ${what} was not added: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}
