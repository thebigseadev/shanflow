// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AtRiskEntry,
  ColdWriteReason,
  ColdWriteRisk,
  OptionOverrides,
  Session,
  WarmDescriptor
} from '@shared/protocol'
import { coldWriteFloor } from '@shared/protocol'
import { isClaudeSession } from '@shared/engines'
import { cachePrefixChanged, turnConfigFingerprint } from '../../stats/turn-fingerprint'
import type { Ports } from '../../ports'
import type { TurnConfigResolver } from '../turn/turn-config'
import { requireSession } from '../session-lookup'
import { EXPIRED_ROSTER_MAX_IDLE_MS, PARK_TTL_MS, WARM_NOTICE_MS } from './warm-park-timing'

type ColdWritePredictorPorts = Pick<Ports, 'sessionStore'>

export class ColdWritePredictor {
  public constructor(
    private readonly ports: ColdWritePredictorPorts,
    private readonly config: TurnConfigResolver,
    private readonly warmOf: (sessionId: string) => WarmDescriptor | undefined
  ) {}

  public coldWriteRisk(sessionId: string, perCall: OptionOverrides = {}): ColdWriteRisk {
    const session = requireSession(this.ports, sessionId)
    if (!isClaudeSession(session)) return { atRisk: false }
    const config = this.config.resolveTurnConfig(session, perCall)
    const nextFp = turnConfigFingerprint(config)
    const estTokens = session.lastContextTokens
    const risk = (reason?: ColdWriteReason): ColdWriteRisk => ({
      atRisk: reason !== undefined,
      ...(reason ? { reason } : {}),
      ...(estTokens ? { estTokens } : {})
    })
    const warm = this.warmOf(sessionId)
    const lastReplyAt = (warm ?? session.lastWarm)?.at
    if (lastReplyAt !== undefined && Date.now() - lastReplyAt > PARK_TTL_MS) return { ...risk('idle-expired'), lastReplyAt }
    if (!warm) return risk('reopened')
    if (cachePrefixChanged(warm.fingerprint, nextFp)) return risk('config-changed')
    if (warm.model !== config.model) return risk('model-changed')
    return risk()
  }

  public compactionBurnReason(sessionId: string, perCall: OptionOverrides = {}, risk = this.coldWriteRisk(sessionId, perCall)): ColdWriteReason | undefined {
    if (!risk.atRisk || (risk.estTokens ?? 0) < this.floorOf(requireSession(this.ports, sessionId), perCall)) return undefined
    return risk.reason
  }

  public overFloor(session: Session): boolean {
    return isClaudeSession(session) && (session.lastContextTokens ?? 0) >= this.floorOf(session)
  }

  private floorOf(session: Session, perCall: OptionOverrides = {}): number {
    return coldWriteFloor(this.config.effectiveOptions(session, perCall).model)
  }

  public atRiskRoster(): AtRiskEntry[] {
    const now = Date.now()
    const roster: AtRiskEntry[] = []
    for (const session of this.ports.sessionStore.listAllSessions()) {
      if (session.archived) continue
      const entry = this.classifyAtRisk(session, now)
      if (entry) roster.push(entry)
    }
    return roster
  }

  private classifyAtRisk(session: Session, now: number): AtRiskEntry | null {
    if (!isClaudeSession(session)) return null
    const tokens = session.lastContextTokens
    if (tokens == null) return null
    const warmAt = this.warmOf(session.id)?.at ?? session.lastWarm?.at
    if (warmAt == null) return null
    const expiresAt = warmAt + PARK_TTL_MS
    const remaining = expiresAt - now
    if (remaining <= 0 ? now - session.lastActiveAt > EXPIRED_ROSTER_MAX_IDLE_MS : remaining > WARM_NOTICE_MS) return null
    if (tokens < this.floorOf(session)) return null
    return remaining <= 0
      ? { sessionId: session.id, tokens, band: 'expired' }
      : { sessionId: session.id, tokens, band: 'expiring', warmExpiresAt: expiresAt }
  }
}
