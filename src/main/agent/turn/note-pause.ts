// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { GenerationTracker } from './generations'

export class NotePause {
  private end: () => void = () => undefined

  public constructor(
    private readonly generations: Pick<GenerationTracker, 'hasUnbegun'>,
    private readonly backgroundTasks: { readonly size: number }
  ) {}

  public over(): Promise<void> {
    if (this.generations.hasUnbegun() || this.backgroundTasks.size > 0) return Promise.resolve()
    return new Promise((resolve) => (this.end = resolve))
  }

  public messageSent(): void {
    this.end()
  }
}
