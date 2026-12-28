// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
interface NavParams {
  frame?: { id?: string; parentId?: string; url?: string; unreachableUrl?: string }
  frameId?: string
  disposition?: string
}

export class PageOwner {
  private readonly made = new Set<number>()
  private readonly own = new Map<number, boolean>()
  private readonly loading = new Set<number>()
  private readonly requested = new Set<number>()
  private readonly mainFrame = new Map<number, string>()
  private readonly addresses = new Map<number, string>()

  public madeTab(tabId: number): void {
    this.made.add(tabId)
  }

  public owns(tabId: number): boolean {
    return this.own.get(tabId) === true
  }

  public ours(tabId: number): boolean {
    return this.made.has(tabId) || this.owns(tabId)
  }

  public address(tabId: number): string | undefined {
    return this.addresses.get(tabId)
  }

  public loadStarts(tabId: number): void {
    this.loading.add(tabId)
  }

  public loadEnds(tabId: number): void {
    this.loading.delete(tabId)
  }

  public event(tabId: number, method: string, raw: unknown): boolean {
    const params = raw as NavParams | undefined
    if (method === 'Page.frameRequestedNavigation') {
      const top = params?.frameId !== undefined && params.frameId === this.mainFrame.get(tabId)
      if (top && params?.disposition === 'currentTab') this.requested.add(tabId)
      return false
    }
    if (method !== 'Page.frameNavigated' || !params?.frame || params.frame.parentId !== undefined) return false
    const asked = this.requested.delete(tabId)
    this.own.set(tabId, this.loading.has(tabId) || (asked && this.owns(tabId)))
    const { url, unreachableUrl = url } = params.frame
    if (unreachableUrl !== undefined) this.addresses.set(tabId, unreachableUrl)
    if (params.frame.id !== undefined) this.mainFrame.set(tabId, params.frame.id)
    return true
  }

  public forget(tabId: number): void {
    this.own.delete(tabId)
    this.requested.delete(tabId)
    this.mainFrame.delete(tabId)
    this.addresses.delete(tabId)
  }

  public closed(tabId: number): void {
    this.forget(tabId)
    this.made.delete(tabId)
  }
}
