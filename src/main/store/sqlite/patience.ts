// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const PAUSE_MS = 100

function pause(): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, PAUSE_MS)
}

export class Patience {
  public constructor(private leftMs: number) {}

  public retry<T>(work: () => T, isFinal: (error: unknown) => boolean): T {
    for (;;) {
      const startedAt = performance.now()
      try {
        return work()
      } catch (error) {
        if (isFinal(error) || this.leftMs <= 0) throw error
        pause()
        this.leftMs -= performance.now() - startedAt
      }
    }
  }
}
