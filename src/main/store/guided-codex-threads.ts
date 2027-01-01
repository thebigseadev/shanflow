// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Persistence } from './store'

export class GuidedCodexThreadsStore {
  public constructor(private readonly persist: Persistence) {}

  public has(threadId: string): boolean {
    return this.persist.data.guidedCodexThreads?.includes(threadId) ?? false
  }

  public add(threadId: string): void {
    this.persist.data.guidedCodexThreads = [...(this.persist.data.guidedCodexThreads ?? []), threadId]
    this.persist.saveValue('guidedCodexThreads')
  }

  public delete(threadId: string): void {
    const held = this.persist.data.guidedCodexThreads
    if (!held?.includes(threadId)) return
    this.persist.data.guidedCodexThreads = held.filter((id) => id !== threadId)
    this.persist.saveValue('guidedCodexThreads')
  }
}
