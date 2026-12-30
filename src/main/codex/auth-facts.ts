// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineAccountKind, EngineState } from '@shared/protocol'
import { isRecord } from './approval-facts'
import type { CodexUnavailableError } from './errors'
import type { AccountRead } from './m3-seams'
import type { PlanType } from './server/protocol/PlanType'
import type { CodexErrorInfo } from './server/protocol/v2/CodexErrorInfo'
import type { GetAccountResponse } from './server/protocol/v2/GetAccountResponse'

const PLAN_LABELS: ReadonlyMap<string, string> = new Map([
  ['free', 'Free'],
  ['go', 'Go'],
  ['plus', 'Plus'],
  ['pro', 'Pro'],
  ['prolite', 'Pro Lite'],
  ['promax', 'Pro Max'],
  ['team', 'Team'],
  ['business', 'Business'],
  ['ent26', 'Enterprise']
])

const PLAN_FAMILIES: ReadonlyArray<[prefix: string, label: string]> = [
  ['self_serve_business_', 'Business'],
  ['enterprise', 'Enterprise'],
  ['edu', 'Edu']
]

export function planLabel(planType: PlanType | string | null | undefined): string | undefined {
  if (!planType) return undefined
  return PLAN_LABELS.get(planType) ?? PLAN_FAMILIES.find(([prefix]) => planType.startsWith(prefix))?.[1]
}

export function accountFacts(reply: GetAccountResponse): AccountRead {
  const { account } = reply
  if (account === null) return reply.requiresOpenaiAuth ? { kind: 'signed-out' } : { kind: 'signed-in', account: 'provider' }
  switch (account.type) {
    case 'apiKey':
      return { kind: 'signed-in', account: 'apiKey' }
    case 'chatgpt':
      return { kind: 'signed-in', account: 'chatgpt', plan: planLabel(account.planType), email: account.email ?? undefined }
    case 'amazonBedrock':
      return { kind: 'signed-in', account: 'bedrock' }
    default:
      return { kind: 'signed-in', account: 'provider' }
  }
}

export function stateOf(err: CodexUnavailableError): EngineState {
  switch (err.reason) {
    case 'not-found':
      return 'missing'
    case 'version':
      return 'unsupported'
    case 'signed-out':
      return 'signed-out'
    case 'spawn-failed':
    case 'crash-loop':
      return 'cant-start'
  }
}

export function authRejected(info: CodexErrorInfo | null | undefined): boolean {
  if (info === 'unauthorized') return true
  if (typeof info !== 'object' || info === null || Object.keys(info).length !== 1) return false
  return httpStatusOf(info) === 401
}

const HTTP_ARMS: ReadonlySet<string> = new Set([
  'httpConnectionFailed',
  'responseStreamConnectionFailed',
  'responseStreamDisconnected',
  'responseTooManyFailedAttempts'
])

export function httpStatusOf(info: CodexErrorInfo | null): number | undefined {
  if (typeof info !== 'object' || info === null) return undefined
  const [key, arm] = Object.entries<unknown>(info)[0] ?? []
  if (key === undefined || !HTTP_ARMS.has(key) || !isRecord(arm)) return undefined
  return typeof arm.httpStatusCode === 'number' ? arm.httpStatusCode : undefined
}

export function rejectsLogin(account: EngineAccountKind | undefined): boolean {
  return account === undefined || account === 'chatgpt' || account === 'apiKey'
}
