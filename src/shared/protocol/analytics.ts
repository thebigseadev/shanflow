// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from './domain'

export interface UsageSnapshot {
  contextTokens: number
  contextWindow?: number
  costUsd?: number
  tokens?: number
}

export interface PlanUsageBucket {
  utilization: number
  resetsAt: string
}

export interface PlanUsage {
  fiveHour: PlanUsageBucket | null
  sevenDay: PlanUsageBucket | null
  sevenDayOpus: PlanUsageBucket | null
  sevenDaySonnet: PlanUsageBucket | null
  modelScoped?: PlanUsageModelBucket[]
}

export interface PlanUsageModelBucket extends PlanUsageBucket {
  label: string
}

export interface PlanUsageSample {
  at: number
  utilization: number
  resetsAt: string
}

export type Spread =
  | { kind: 'iqr'; p25: number; p75: number }
  | { kind: 'range'; min: number; max: number }

export interface CyclesStat {
  count: number
  n: number
  meanPrompts: number
  medianPrompts: number
  spread: Spread
}

export interface ContextStatGroup {
  sessions: number
  sessionsCompacted: number
  promptsToFirstCompaction: CyclesStat | null
  promptsPerCycle: CyclesStat | null
  compactionsPerSession: { total: number; mean: number }
}

export interface ContextSessionRow {
  sessionId: string | null
  agentSessionId: string
  title: string
  archived: boolean
  compactions: number
  promptsToFirstCompaction: number | null
  meanPromptsPerCycle: number | null
  lastModel: string | null
}

export interface ContextProjectStats {
  projectId: string
  projectName: string
  stats: ContextStatGroup
  sessions: ContextSessionRow[]
}

export interface ContextStats {
  generatedAt: number
  global: ContextStatGroup
  byModel: Record<string, ContextStatGroup>
  byProject: ContextProjectStats[]
}

export interface ContextFilters {
  window?: 'all' | '30d' | '7d' | '3d' | '1d'
  model?: string | null
  includeArchived?: boolean
}

export interface UnpricedSlice {
  model: string
  tokens: number
}

export interface UsageCost {
  usd: number
  unpriced: UnpricedSlice[]
}

export interface UsageCostSplit extends UsageCost {
  warmUsd: number
  coldUsd: number
  outputUsd: number
}

export interface UsageSessionRow {
  engine: AgentEngine
  sessionId: string | null
  agentSessionId: string
  title: string
  archived: boolean
  tokens: number
  cacheReadInputTokens: number
  totalInputTokens: number
  compactions: number
  lastModel: string | null
  lastActiveAt: number
  cost: UsageCost
}

export interface UsageProjectRollup {
  projectId: string
  projectName: string
  tokens: number
  share: number
  cacheReadInputTokens: number
  totalInputTokens: number
  sessions: number
  sessionsActive: number
  turns: number
  compactions: number
  cost: UsageCost
  rows: UsageSessionRow[]
}

export interface UsageTimeBucket {
  tokens: number
  inputTokens: number
  cacheReadInputTokens: number
  cost: UsageCostSplit
}

export interface UsageDayBucket extends UsageTimeBucket {
  day: string
}

export interface UsageHourBucket extends UsageTimeBucket {
  hour: number
}

export interface UsageModelRollup {
  engine: AgentEngine
  model: string
  tokens: number
  inputTokens: number
  outputTokens: number
  cacheReadInputTokens: number
  sessions: number
}

export type UsageType = 'main' | 'nested' | 'scheduled'

export interface UsageTypeRollup {
  type: UsageType
  tokens: number
  inputTokens: number
  outputTokens: number
  cacheReadInputTokens: number
  sessions: number
}

export interface UsageGuardrails {
  autoCompactions: number
  tokensAvoided: number
}

export interface UsageRhythm {
  promptsByDay: Record<string, number>
  promptHours: number[]
}

export interface UsageStats {
  generatedAt: number
  totalTokens: number
  cacheReadInputTokens: number
  totalInputTokens: number
  projectCount: number
  sessionCount: number
  turns: number
  compactionTotal: number
  models: string[]
  byProject: UsageProjectRollup[]
  byDay: UsageDayBucket[]
  byHour: UsageHourBucket[]
  byModel: UsageModelRollup[]
  byType: UsageTypeRollup[]
  guardrails: UsageGuardrails | null
  coldWrites: { count: number; tokens: number }
  rhythm: UsageRhythm
  cost: UsageCost
  engine: UsageEngine
  engines: AgentEngine[]
  caps: UsageCaps
  capsByEngine: Partial<Record<AgentEngine, UsageCaps>>
}

export type UsageEngine = AgentEngine | 'all'

export interface UsageCaps {
  cacheReads: boolean
  coldWrites: boolean
  compactions: boolean
  planCard: boolean
}

export interface UsageFilters {
  window?: 'all' | '30d' | '7d' | '1d' | undefined
  model?: string | null
  includeArchived?: boolean
  engine?: UsageEngine | undefined
}

export const usageFilterKey = (f: UsageFilters = {}): string =>
  JSON.stringify([f.window ?? 'all', f.model ?? null, f.includeArchived !== false, f.engine ?? 'claude'])

export interface AnalyticsApi {
  getPlanUsage(): Promise<PlanUsage | null>
  getSavedPlanUsage(): Promise<PlanUsage | null>
  getPlanUsageHistory(): Promise<PlanUsageSample[]>
  getContextStats(filters?: ContextFilters): Promise<ContextStats>
  getUsageStats(filters?: UsageFilters): Promise<UsageStats>
  getCachedUsageStats(filters?: UsageFilters): Promise<UsageStats | null>
}
