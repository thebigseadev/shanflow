// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
type Setups = Map<number, Promise<void>>

export class AttachedTabs {
  private readonly sessions = new Map<string, Setups>()

  public ready(sessionId: string, tabId: number, setUp: () => Promise<void>): Promise<void> {
    const tabs = this.sessions.get(sessionId) ?? new Map<number, Promise<void>>()
    this.sessions.set(sessionId, tabs)
    const shared = tabs.get(tabId)
    if (shared) return shared
    const setup = setUp()
    tabs.set(tabId, setup)
    setup.catch(() => {
      if (tabs.get(tabId) === setup) tabs.delete(tabId)
    })
    return setup
  }

  public sessionOf(tabId: number): string | undefined {
    return [...this.sessions].find(([, tabs]) => tabs.has(tabId))?.[0]
  }

  public forget(tabId: number): void {
    for (const tabs of this.sessions.values()) tabs.delete(tabId)
  }

  public take(sessionId: string): Array<[tabId: number, setup: Promise<void>]> {
    const tabs = [...(this.sessions.get(sessionId) ?? [])]
    this.sessions.delete(sessionId)
    return tabs
  }

  public takeAll(): number[] {
    const tabs = [...this.sessions.values()].flatMap((t) => [...t.keys()])
    this.sessions.clear()
    return tabs
  }
}
