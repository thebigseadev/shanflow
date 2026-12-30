// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { turnCost, type TurnTokens } from '@shared/pricing'
import type { UsageCost, UsageCostSplit } from '@shared/protocol'
import type { TokenTurn } from './transcript-facts'

export function turnTokens(t: TokenTurn): TurnTokens {
  const cacheWrite = t.cacheWrite ?? 0
  const cacheWrite1h = t.cacheWrite1h ?? 0
  return {
    at: t.at,
    input: t.inputTotal - t.cacheRead - cacheWrite,
    cacheRead: t.cacheRead,
    cacheWrite5m: cacheWrite - cacheWrite1h,
    cacheWrite1h,
    output: t.tokens - t.inputTotal,
    prompt: t.promptTokens ?? t.inputTotal
  }
}

export class CostTally {
  private warm = 0
  private cold = 0
  private output = 0
  private readonly unpriced = new Map<string, number>()

  public add(t: TokenTurn): void {
    const cost = turnCost(t.model, turnTokens(t), t.serviceTier)
    if (!cost) {
      this.addUnpriced(t.model ?? 'Unknown', t.tokens)
      return
    }
    this.warm += cost.warm
    this.cold += cost.cold
    this.output += cost.output
  }

  public merge(other: CostTally): this {
    this.warm += other.warm
    this.cold += other.cold
    this.output += other.output
    for (const [model, tokens] of other.unpriced) this.addUnpriced(model, tokens)
    return this
  }

  public cost(): UsageCost {
    const unpriced = [...this.unpriced].map(([model, tokens]) => ({ model, tokens })).sort((a, b) => b.tokens - a.tokens)
    return { usd: this.warm + this.cold + this.output, unpriced }
  }

  public split(): UsageCostSplit {
    return { ...this.cost(), warmUsd: this.warm, coldUsd: this.cold, outputUsd: this.output }
  }

  private addUnpriced(model: string, tokens: number): void {
    this.unpriced.set(model, (this.unpriced.get(model) ?? 0) + tokens)
  }
}
