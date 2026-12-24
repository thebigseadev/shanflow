// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export class AppWork {
  private readonly counts = new Map<string, number>()

  public constructor(private readonly onEnded: (sessionId: string) => void) {}

  public count(sessionId: string): number {
    return this.counts.get(sessionId) ?? 0
  }

  public track(sessionId: string, work: Promise<void>): void {
    this.counts.set(sessionId, this.count(sessionId) + 1)
    void work.finally(() => {
      const left = this.count(sessionId) - 1
      if (left) this.counts.set(sessionId, left)
      else this.counts.delete(sessionId)
      this.onEnded(sessionId)
    })
  }
}
