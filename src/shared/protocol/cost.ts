// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from './domain'
import type { ModelId } from './models'

export type ColdWriteReason =
  | 'model-changed'
  | 'config-changed'
  | 'idle-expired'
  | 'reopened'

export interface ColdWriteRisk {
  atRisk: boolean
  reason?: ColdWriteReason
  estTokens?: number
  lastReplyAt?: number
}

export const COLD_WRITE_NOTICE_TOKENS = 200_000

const COLD_WRITE_FLOORS: { match: string; tokens: number }[] = [
  { match: 'haiku', tokens: 600_000 },
  { match: 'sonnet', tokens: 300_000 }
]

const PRICE_VS_OPUS: { match: string; factor: number }[] = [
  { match: 'haiku', factor: 1 / 6 },
  { match: 'fable', factor: 2 },
  { match: 'sonnet', factor: 1 / 3 }
]

function lookup<T extends { match: string }>(table: T[], model: string | undefined): T | undefined {
  const id = model?.toLowerCase() ?? ''
  return table.find((row) => id.includes(row.match))
}

export function coldWriteFloor(model: string | undefined): number {
  return lookup(COLD_WRITE_FLOORS, model)?.tokens ?? COLD_WRITE_NOTICE_TOKENS
}

export function priceVsOpus(model: string | undefined): number {
  return lookup(PRICE_VS_OPUS, model)?.factor ?? 1
}

export const ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024

export interface LastBurn {
  tokens: number
  at?: number | undefined
  reason?: ColdWriteReason | 'unpredicted'
  schemaVersion?: number
}

export interface WarmDescriptor {
  model: ModelId
  fingerprint: string
  at: number
  schemaVersion?: number
}

export interface AtRiskEntry {
  sessionId: string
  tokens: number
  band: 'expiring' | 'expired'
  warmExpiresAt?: number
}

export interface NearLimitWarning {
  windowId: string
  modelLabel?: string
  used: number
  resetsAt: string
  pastLimit: 'billing' | 'stops' | 'unknown'
  readAt?: number
  engine: AgentEngine
  label?: string | undefined
}

export interface NearLimitSessionRow {
  sessionId: string
  state: 'running' | 'warm' | 'cold'
  tokens?: number
  engine: AgentEngine
  actions: ReadonlyArray<'stop' | 'compact' | 'keepGoing'>
  listWhenIdle: boolean
  large?: true
}

export interface NearLimitApi {
  getNearLimitWarnings(): Promise<NearLimitWarning[]>
  answerNearLimit(windowIds: string[]): Promise<void>
  getNearLimitSessions(): Promise<NearLimitSessionRow[]>
}

export interface ClaudeMd {
  path: string
  content: string
  exists: boolean
}
