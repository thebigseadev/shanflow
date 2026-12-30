// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export const PRICES_AS_OF = '2026-12-30'

export interface ListPrice {
  input: number
  output: number
  cacheRead: number
  cacheWrite5m?: number
  cacheWrite1h?: number
}

export type ServiceTier = 'standard' | 'priority' | 'flex'

export interface ModelPrice {
  base: ListPrice
  long?: { over: number; price: ListPrice }
  tiers?: Readonly<Record<Exclude<ServiceTier, 'standard'>, number>>
  earlier?: { until: number; price: ModelPrice }
}

export interface TurnTokens {
  at: number
  input: number
  cacheRead: number
  cacheWrite5m: number
  cacheWrite1h: number
  output: number
  prompt: number
}

export interface TurnCost {
  warm: number
  cold: number
  output: number
}

type ClaudeRow = readonly [input: number, cacheWrite5m: number, cacheWrite1h: number, cacheRead: number, output: number]
const claudeRate = ([input, cacheWrite5m, cacheWrite1h, cacheRead, output]: ClaudeRow): ListPrice => ({
  input,
  output,
  cacheRead,
  cacheWrite5m,
  cacheWrite1h
})
const claude = (row: ClaudeRow): ModelPrice => ({ base: claudeRate(row) })
const OPENAI_SHORT_CONTEXT = 272_000
const openai = (input: number, cacheRead: number, output: number, long?: ListPrice): ModelPrice => ({
  base: { input, output, cacheRead },
  ...(long && { long: { over: OPENAI_SHORT_CONTEXT, price: long } })
})

const GEMINI_TIERS = { priority: 1.8, flex: 0.5 } as const
const GEMINI_SHORT_CONTEXT = 200_000
const gemini = (input: number, cacheRead: number, output: number, long?: ListPrice): ModelPrice => ({
  base: { input, output, cacheRead },
  ...(long && { long: { over: GEMINI_SHORT_CONTEXT, price: long } }),
  tiers: GEMINI_TIERS
})

const changedOn = (day: string, earlier: ModelPrice, now: ModelPrice): ModelPrice => ({
  ...now,
  earlier: { until: Date.parse(`${day}T00:00:00-08:00`), price: earlier }
})
const GEMINI_4_TOP = changedOn('2026-12-01', gemini(2, 0.1, 10), gemini(4, 0.2, 20))
const GEMINI_FLASH = changedOn('2027-01-01', gemini(0.75, 0.075, 3.75), gemini(1.5, 0.15, 7.5))

const LIST_PRICES: Readonly<Record<string, ModelPrice>> = {
  'Fable 5.2': claude([8, 10, 16, 0.2, 40]),
  'Fable 5.1': claude([10, 12.5, 20, 0.25, 50]),
  'Fable 5': claude([10, 12.5, 20, 1, 50]),
  'Opus 5.6': claude([4, 5, 8, 0.2, 20]),
  'Opus 5.5': claude([4, 5, 8, 0.2, 20]),
  'Opus 5': claude([5, 6.25, 10, 0.5, 25]),
  'Opus 4.8': claude([5, 6.25, 10, 0.5, 25]),
  'Opus 4.7': claude([5, 6.25, 10, 0.5, 25]),
  'Opus 4.6': claude([5, 6.25, 10, 0.5, 25]),
  'Opus 4.5': claude([5, 6.25, 10, 0.5, 25]),
  'Sonnet 5.6': claude([2, 2.5, 4, 0.1, 10]),
  'Sonnet 5.5': claude([2, 2.5, 4, 0.1, 10]),
  'Sonnet 5': claude([2, 2.5, 4, 0.2, 10]),
  'Sonnet 4.6': claude([3, 3.75, 6, 0.3, 15]),
  'Sonnet 4.5': claude([3, 3.75, 6, 0.3, 15]),
  'Haiku 5.5': { base: claudeRate([0.1, 0.125, 0.2, 0.01, 0.5]), long: { over: 100_000, price: claudeRate([0.5, 0.625, 1, 0.05, 2.5]) } },
  'Haiku 4.5': claude([1, 1.25, 2, 0.1, 5]),
  'gpt-6.3-astra': openai(8, 0.4, 40, { input: 16, cacheRead: 0.8, output: 60 }),
  'gpt-6.2-astra': openai(8, 0.4, 40, { input: 16, cacheRead: 0.8, output: 60 }),
  'gpt-6.2-sol': openai(2, 0.1, 10, { input: 4, cacheRead: 0.2, output: 15 }),
  'gpt-6-astra': openai(10, 1, 50, { input: 20, cacheRead: 2, output: 75 }),
  'gpt-6.1-sol': openai(2, 0.1, 10, { input: 4, cacheRead: 0.2, output: 15 }),
  'gpt-6.1-terra': openai(1, 0.05, 5, { input: 2, cacheRead: 0.1, output: 7.5 }),
  'gpt-6-luna': openai(0.1, 0.01, 0.5, { input: 0.2, cacheRead: 0.02, output: 0.75 }),
  'gpt-6-sol': openai(2, 0.2, 10, { input: 4, cacheRead: 0.4, output: 15 }),
  'gpt-5.6-sol': changedOn(
    '2026-11-30',
    openai(4, 0.4, 20, { input: 8, cacheRead: 0.8, output: 30 }),
    openai(5, 0.5, 30, { input: 10, cacheRead: 1, output: 45 })
  ),
  'gpt-5.6-terra': openai(2, 0.2, 12, { input: 4, cacheRead: 0.4, output: 18 }),
  'gpt-5.6-luna': openai(0.2, 0.02, 1.2, { input: 0.4, cacheRead: 0.04, output: 1.8 }),
  'gpt-5.5': openai(5, 0.5, 30, { input: 10, cacheRead: 1, output: 45 }),
  'gpt-5.4': openai(2.5, 0.25, 15, { input: 5, cacheRead: 0.5, output: 22.5 }),
  'gpt-5.4-mini': openai(0.75, 0.075, 4.5),
  'gpt-5.4-nano': openai(0.2, 0.02, 1.25),
  'gpt-5.3-codex': openai(1.75, 0.175, 14),
  'gpt-5.2': openai(1.75, 0.175, 14),
  'gpt-5.1': openai(1.25, 0.125, 10),
  'gpt-5': openai(1.25, 0.125, 10),
  'gpt-5-mini': openai(0.25, 0.025, 2),
  'gpt-5-nano': openai(0.05, 0.005, 0.4),
  'gemini-4-carbon': GEMINI_4_TOP,
  'gemini-4-argon': GEMINI_4_TOP,
  'gemini-4-neon': gemini(3, 0.15, 15),
  'gemini-helium': gemini(1.5, 0.075, 7.5),
  'gemini-4-hydrogen': gemini(1.5, 0.075, 7.5),
  'gemini-3.8-flash': GEMINI_FLASH,
  'gemini-3.6-flash': GEMINI_FLASH,
  'gemini-3.5-flash-lite': gemini(0.3, 0.03, 2.5),
  'gemini-3.1-flash-lite': gemini(0.25, 0.025, 1.5),
  'gemini-3.1-pro-preview': gemini(2, 0.2, 12, { input: 4, cacheRead: 0.4, output: 18 }),
  'gemini-3-flash-preview': gemini(0.5, 0.05, 3)
}

const ONE_M_SUFFIX = ' (1M context)'
const PER_M = 1_000_000

export function priceOf(model: string | null, at = Date.now()): ModelPrice | null {
  if (model === null) return null
  const key = model.endsWith(ONE_M_SUFFIX) ? model.slice(0, -ONE_M_SUFFIX.length) : model
  const price = Object.hasOwn(LIST_PRICES, key) ? (LIST_PRICES[key] ?? null) : null
  return price?.earlier && at < price.earlier.until ? price.earlier.price : price
}

export function turnCost(model: string | null, t: TurnTokens, tier: ServiceTier = 'standard'): TurnCost | null {
  const price = priceOf(model, t.at)
  if (!price) return null
  const p = price.long && t.prompt > price.long.over ? price.long.price : price.base
  const m = tier === 'standard' ? 1 : (price.tiers?.[tier] ?? 1)
  const writes = t.cacheWrite5m * (p.cacheWrite5m ?? p.input) + t.cacheWrite1h * (p.cacheWrite1h ?? p.input)
  return {
    warm: (t.cacheRead * p.cacheRead * m) / PER_M,
    cold: ((t.input * p.input + writes) * m) / PER_M,
    output: (t.output * p.output * m) / PER_M
  }
}
