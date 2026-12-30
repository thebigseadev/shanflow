// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ServerNotification } from './server/protocol/ServerNotification'

export class LoadedThreads {
  private readonly loaded = new Map<string, number>()
  private readonly bareLoads = new Map<string, number>()
  private readonly shapes = new Map<string, string | undefined>()
  private readonly untold = new Set<string>()
  private readonly told = new Set<string>()

  public has(threadId: string, generation: number): boolean {
    return this.loaded.get(threadId) === generation
  }

  public shapeOf(threadId: string): string | undefined {
    return this.shapes.get(threadId)
  }

  public bare(threadId: string, generation: number): boolean {
    return this.bareLoads.get(threadId) === generation
  }

  public mark(threadId: string, generation: number, shape?: string | undefined): void {
    this.bareLoads.delete(threadId)
    this.loaded.set(threadId, generation)
    this.shapes.set(threadId, shape)
  }

  public markBare(threadId: string, generation: number): void {
    if (!this.has(threadId, generation)) this.bareLoads.set(threadId, generation)
  }

  public unmark(threadId: string): void {
    this.loaded.delete(threadId)
    this.bareLoads.delete(threadId)
    this.shapes.delete(threadId)
  }

  public withoutProject(threadId: string, off: boolean): void {
    if (!off) this.untold.delete(threadId)
    else if (!this.told.has(threadId)) this.untold.add(threadId)
  }

  public takeUntold(threadId: string): boolean {
    this.told.add(threadId)
    return this.untold.delete(threadId)
  }

  public clear(): void {
    this.loaded.clear()
    this.bareLoads.clear()
    this.shapes.clear()
  }
}

export function unloadedThreadOf(n: ServerNotification): string | undefined {
  if (n.method === 'thread/closed') return n.params.threadId
  if (n.method === 'thread/status/changed' && n.params.status.type === 'notLoaded') return n.params.threadId
  return undefined
}
