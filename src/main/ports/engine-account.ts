// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from '@shared/protocol'

export interface AccountIdentity {
  signedIn: boolean
  id?: string | undefined
}

export interface EngineAccount {
  readonly engine: AgentEngine
  saved?(): AccountIdentity | undefined
  onIdentity(listener: (identity: AccountIdentity | undefined) => void): () => void
  forget(): void
  readUsage?(): void
}
