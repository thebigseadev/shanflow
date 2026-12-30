// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, ColdWriteReason, LastBurn, Session } from '@shared/protocol'
import { COLD_WRITE_NOTICE_TOKENS, SCHEMA_VERSION } from '@shared/protocol'
import type { Ports } from '../../ports'

type UsageRecorderPorts = Pick<Ports, 'sessionStore'>

export class UsageRecorder {
  public constructor(
    private readonly ports: UsageRecorderPorts,
    private readonly predictedReasonFor: (sessionId: string) => ColdWriteReason | undefined
  ) {}

  public remember(e: Extract<AgentEvent, { type: 'usage' }>): void {
    const s = this.ports.sessionStore.getSession(e.sessionId)
    if (!s) return
    let persist = false
    if (e.contextWindow !== undefined && s.lastModelWindow !== e.contextWindow) {
      s.lastModelWindow = e.contextWindow
      persist = true
    }
    if (e.contextTokens !== undefined && noteContext(s, e.contextTokens)) persist = true
    if (e.coldWriteTokens !== undefined) {
      persist = true
      if (e.coldWriteTokens >= COLD_WRITE_NOTICE_TOKENS) {
        const reason: LastBurn['reason'] = this.predictedReasonFor(e.sessionId) ?? 'unpredicted'
        s.lastBurn = { tokens: e.coldWriteTokens, at: Date.now(), reason, schemaVersion: SCHEMA_VERSION }
      } else if (s.lastBurn) {
        delete s.lastBurn
      }
    }
    if (persist) this.ports.sessionStore.upsertSession(s)
  }
}

function noteContext(s: Session, tokens: number): boolean {
  const dropped = s.lastContextTokens !== tokens && tokens < (s.lastContextTokens ?? Number.POSITIVE_INFINITY)
  s.lastContextTokens = tokens
  s.lastContextAt = Date.now()
  return dropped
}
