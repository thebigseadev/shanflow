// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine, AgentEvent } from '@shared/protocol'
import type { AccountIdentity, EngineAccount } from '../../ports'
import type { NearLimitMonitor } from './near-limit-monitor'
import { NO_PLAN_USAGE } from './plan-usage-reader'

export function accountChanged(prev: AccountIdentity | undefined, next: AccountIdentity | undefined): boolean {
  if (next === undefined) return false
  if (!next.signedIn) return prev?.signedIn !== false
  if (prev === undefined) return false
  return !prev.signedIn || (prev.id !== undefined && next.id !== undefined && prev.id !== next.id)
}

export class AccountWatcher {
  private readonly known = new Map<AgentEngine, AccountIdentity>()

  public constructor(
    private readonly warnings: Pick<NearLimitMonitor, 'onReadings'>,
    private readonly emit: (e: AgentEvent) => void,
    private readonly now: () => number = Date.now
  ) {}

  public watch(account: EngineAccount): () => void {
    const saved = account.saved?.()
    if (saved) this.known.set(account.engine, saved)
    return account.onIdentity((next) => this.seen(account, next))
  }

  private seen(account: EngineAccount, next: AccountIdentity | undefined): void {
    if (next === undefined) return
    const prev = this.known.get(account.engine)
    this.known.set(account.engine, next.signedIn && next.id === undefined && prev?.signedIn ? prev : next)
    if (!accountChanged(prev, next)) return
    account.forget()
    this.warnings.onReadings({ engine: account.engine, readings: [] })
    const engine = account.engine
    this.emit(engine === 'claude' ? { type: 'plan.usage', usage: NO_PLAN_USAGE } : { type: 'engine.limits', limits: { engine, windows: [], at: this.now() } })
    if (next.signedIn) account.readUsage?.()
  }
}
