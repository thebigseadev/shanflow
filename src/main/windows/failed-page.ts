// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export class FailedPage {
  private healthy: string | undefined
  private failed: string | undefined
  private readonly gone = new Set<string>()

  public get shown(): boolean {
    return this.failed !== undefined
  }

  public report(page: string): void {
    if (this.healthy === undefined ? !this.gone.has(page) : page === this.healthy) this.failed = page
  }

  public ready(page: string): void {
    this.healthy = page
    this.failed = undefined
  }

  public left(): void {
    for (const page of [this.healthy, this.failed]) if (page !== undefined) this.gone.add(page)
    this.healthy = this.failed = undefined
  }
}

export const failedPage = new FailedPage()
