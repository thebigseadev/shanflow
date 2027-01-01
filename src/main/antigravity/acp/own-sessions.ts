// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { logger } from '../../platform/logger'
import { SAVED_VALUE, type SavedValues } from '../../ports'

const log = logger('antigravity/own-sessions')

export class AgyOwnSessions {
  private ids: Set<string> | undefined

  public constructor(private readonly values: SavedValues) {}

  public has(agyId: string): boolean {
    return this.load().has(agyId)
  }

  public add(agyId: string): void {
    const ids = this.load()
    if (ids.has(agyId)) return
    ids.add(agyId)
    try {
      this.values.set(SAVED_VALUE.agyOwnSessions, [...ids])
    } catch (err) {
      log.warn(`own sessions not written: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  private load(): Set<string> {
    this.ids ??= new Set(this.saved())
    return this.ids
  }

  private saved(): string[] {
    try {
      return (this.values.get(SAVED_VALUE.agyOwnSessions) as string[] | undefined) ?? []
    } catch (err) {
      log.warn(`own sessions count as none: ${err instanceof Error ? err.message : String(err)}`)
      return []
    }
  }
}
