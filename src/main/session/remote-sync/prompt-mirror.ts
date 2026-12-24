// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Ports } from '../../ports'
import { isApprovalPrompt } from '../../transcript'

export const MAX_SHOWN_PER_SESSION = 256

type Shown = 'typed-there' | 'mirrored'

export class PromptMirror {
  private readonly shown = new Map<string, Map<string, Shown>>()

  public constructor(private readonly ports: Pick<Ports, 'remoteBridge'>) {}

  public typedOnPhone(sessionId: string, id: string | undefined): void {
    if (id !== undefined) this.mark(sessionId, id, 'typed-there')
  }

  public cameFromPhone(sessionId: string, id: string | undefined): boolean {
    return id !== undefined && this.shown.get(sessionId)?.get(id) === 'typed-there'
  }

  public speak(sessionId: string, text: string, ids: ReadonlyArray<string | undefined>): void {
    if (/^\s*\//.test(text) || isApprovalPrompt(text)) return
    const own = ids.filter((id) => id !== undefined)
    const seen = this.shown.get(sessionId)
    const already = own.some((id) => seen?.has(id))
    for (const id of own) this.mark(sessionId, id, seen?.get(id) ?? 'mirrored')
    if (!already) this.ports.remoteBridge?.mirrorPrompt(sessionId, text)
  }

  public drop(sessionId: string): void {
    this.shown.delete(sessionId)
  }

  private mark(sessionId: string, id: string, shown: Shown): void {
    const ids = this.shown.get(sessionId) ?? new Map<string, Shown>()
    ids.delete(id)
    ids.set(id, shown)
    for (const oldest of ids.keys()) {
      if (ids.size <= MAX_SHOWN_PER_SESSION) break
      ids.delete(oldest)
    }
    this.shown.set(sessionId, ids)
  }
}
