// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ClaudeAuthWithoutConnectors } from './mcp-wire'
import type { AgentEngine } from './domain'

export interface ClaudeAccount {
  email?: string
  plan?: string
  planName?: string
  version?: string
  outputStyles?: string[]
  auth?: ClaudeAuthWithoutConnectors
}

export interface AccountFacts {
  claude?: ClaudeAccount
}

/** What ShanFlow can do with a session in its own engine's app. */
export interface NativeSessionInfo {
  engine: AgentEngine
  canOpen: boolean
  canReveal: boolean
}

export interface OsApi {
  openInEditor(path: string): Promise<void>
  showInFinder(path: string): Promise<void>
  showInTerminal(path: string): Promise<void>
  openInBrowser(path: string): Promise<void>
  getAccount(): Promise<AccountFacts>
  setKeepAwake(on: boolean): Promise<void>
  nativeSession(sessionId: string): Promise<NativeSessionInfo | null>
  openNativeSession(sessionId: string): Promise<boolean>
  revealNativeSession(sessionId: string): Promise<boolean>
}
