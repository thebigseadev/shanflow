// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export class Coalesced {
  private timer: NodeJS.Timeout | undefined

  public constructor(
    private readonly delayMs: number,
    private readonly work: () => void
  ) {}

  public ask(): void {
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.work()
    }, this.delayMs)
    this.timer.unref()
  }

  public stop(): void {
    clearTimeout(this.timer)
    this.timer = undefined
  }
}
