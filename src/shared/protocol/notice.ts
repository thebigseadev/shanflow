// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export type FailureKind = 'auth' | 'billing' | 'overload' | 'context' | 'refusal' | 'model' | 'engine' | 'other'

export type ClaudeRefusal = 'terms' | 'org-ended'

export type KeyTrouble = 'rejected' | 'no-key'

export type AuthReason = 'signed-out' | 'expired' | KeyTrouble | 'verify' | ClaudeRefusal

export interface TurnFailure {
  authReason?: AuthReason | undefined
  kind: 'failed'
  failure: FailureKind
  message: string
  planLimit?: true
  autoContinuedAt?: number
}

export type TurnNotice = TurnFailure | { kind: 'stopped' } | { kind: 'new-conversation' }

export interface IgnoredSetting {
  name: string
  server?: string
  untrusted?: true
}
