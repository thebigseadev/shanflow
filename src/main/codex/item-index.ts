// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { QuestionAnchor } from '../ports'
import type { ServerNotification } from './server/protocol/ServerNotification'
import type { JsonValue } from './server/protocol/serde_json/JsonValue'
import type { FileUpdateChange } from './server/protocol/v2/FileUpdateChange'
import type { ThreadItem } from './server/protocol/v2/ThreadItem'

export interface McpCallRef {
  readonly itemId: string
  readonly turnId: string
  readonly server: string
  readonly tool: string
  readonly arguments: JsonValue
}

type Entry = { readonly threadId: string; readonly changes: FileUpdateChange[] } | { readonly threadId: string; readonly call: McpCallRef }

const MAX_ENTRIES = 512

const keyOf = (threadId: string, itemId: string): string => `${threadId}\u0000${itemId}`

export class ItemIndex {
  private readonly entries = new Map<string, Entry>()
  private readonly latest = new Map<string, { turnId: string; itemId: string }>()

  public observe(n: ServerNotification): void {
    switch (n.method) {
      case 'item/started':
        this.latest.set(n.params.threadId, { turnId: n.params.turnId, itemId: n.params.item.id })
        this.started(n.params.threadId, n.params.turnId, n.params.item)
        break
      case 'item/fileChange/patchUpdated':
        this.put(n.params.threadId, n.params.itemId, { threadId: n.params.threadId, changes: n.params.changes })
        break
      case 'item/completed':
        this.entries.delete(keyOf(n.params.threadId, n.params.item.id))
        break
    }
  }

  public fileChanges(threadId: string, itemId: string): FileUpdateChange[] | undefined {
    const entry = this.entries.get(keyOf(threadId, itemId))
    return entry && 'changes' in entry ? entry.changes : undefined
  }

  public mcpCalls(threadId: string, serverName: string): McpCallRef[] {
    return [...this.entries.values()].flatMap((e) => ('call' in e && e.threadId === threadId && e.call.server === serverName ? [e.call] : []))
  }

  public lastStarted(threadId: string, turnId: string): string | undefined {
    const latest = this.latest.get(threadId)
    return latest?.turnId === turnId ? latest.itemId : undefined
  }

  public lastIn(threadId: string): QuestionAnchor | undefined {
    const latest = this.latest.get(threadId)
    return latest && { turnId: latest.turnId, afterItemId: latest.itemId }
  }

  public clear(): void {
    this.entries.clear()
    this.latest.clear()
  }

  private started(threadId: string, turnId: string, item: ThreadItem): void {
    if (item.type === 'fileChange') this.put(threadId, item.id, { threadId, changes: item.changes })
    else if (item.type === 'mcpToolCall') {
      const call = { itemId: item.id, turnId, server: item.server, tool: item.tool, arguments: item.arguments }
      this.put(threadId, item.id, { threadId, call })
    }
  }

  private put(threadId: string, itemId: string, entry: Entry): void {
    this.entries.set(keyOf(threadId, itemId), entry)
    if (this.entries.size <= MAX_ENTRIES) return
    const oldest = this.entries.keys().next().value
    if (oldest !== undefined) this.entries.delete(oldest)
  }
}
