// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { coldWriteFloor, type ColdWriteRisk, type ModelId, type Session } from '@shared/protocol'
import { ENGINES, isExternalEngine, sessionEngine } from '@shared/engines'
import { externalEngine, type Ports } from '../../ports'
import type { TurnConfigResolver } from '../turn/turn-config'
import type { WarmParkManager } from './warm-park'
import { PARK_TTL_MS } from './warm-park-timing'

const FAMILY_LIMITS = new Map([
  ['astra', 150_000],
  ['sol', 250_000],
  ['terra', 250_000],
  ['luna', 250_000],
  ['carbon', 200_000],
  ['neon', 250_000],
  ['hydrogen', 300_000],
  ['helium', 300_000]
])

function limitElsewhere(model: ModelId | undefined): number {
  const family = model?.split(/[^a-z]+/).find((word) => FAMILY_LIMITS.has(word))
  return family ? FAMILY_LIMITS.get(family)! : coldWriteFloor(model)
}

export class LargeSessions {
  public constructor(
    private readonly ports: Pick<Ports, 'sessionStore' | 'codexEngine' | 'antigravityEngine'>,
    private readonly warmPark: Pick<WarmParkManager, 'predictor' | 'parkedSessionIds'>,
    private readonly config: Pick<TurnConfigResolver, 'effectiveOptions'>
  ) {}

  public has(sessionId: string, risk?: ColdWriteRisk): boolean {
    const { predictor } = this.warmPark
    const session = this.ports.sessionStore.getSession(sessionId)
    return session !== undefined && predictor.overFloor(session) && predictor.compactionBurnReason(sessionId, {}, risk) === undefined
  }

  public parked(): string[] {
    return this.warmPark.parkedSessionIds().filter((id) => this.has(id))
  }

  public elsewhere(): string[] {
    return this.ports.sessionStore.listAllSessions().filter((s) => this.largeElsewhere(s)).map((s) => s.id)
  }

  public tokensOf(sessionId: string): number | undefined {
    return this.ports.sessionStore.getSession(sessionId)?.lastContextTokens
  }

  public count(): number {
    return this.parked().length + this.elsewhere().length
  }

  private largeElsewhere(s: Session): boolean {
    const engine = sessionEngine(s)
    if (s.archived || !isExternalEngine(engine) || Date.now() - (s.lastContextAt ?? 0) >= PARK_TTL_MS) return false
    const { model } = this.config.effectiveOptions(s)
    const runs = model === ENGINES[engine].defaultModel ? externalEngine(this.ports, engine)?.defaultModel() : model
    return (s.lastContextTokens ?? 0) > limitElsewhere(runs)
  }
}
