// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'crypto'
import type { AgentEngine, Session } from '@shared/protocol'
import { asAgentSessionId, sessionRoot } from '@shared/protocol'
import { ENGINE_NAME, carryTargets, sessionEngine } from '@shared/engines'
import { UNAVAILABLE_WHY } from '@shared/nesting'
import type { CarriedConversation, CarryRequest, CarrySeedParams, EngineCarry, Ports } from '../ports'
import { logger } from '../platform/logger'
import { EngineGate } from './lineage/engine-gate'
import { forkOnto, type ForkTo } from './fork-onto'
import { ForkRefused, type ForkProgress } from './fork-failure'

const slog = logger('session-fork-rewind')

type CrossEngineForkPorts = Pick<Ports, 'sessionStore' | 'transcripts' | 'carry' | 'codexEngine' | 'antigravityEngine' | 'planUsageCache' | 'providers'>

export interface CrossEngineForkHost {
  carrySeedParams(session: Session): Omit<CarrySeedParams, 'agentSessionId'>
}

export class CrossEngineFork {
  public constructor(
    private readonly ports: CrossEngineForkPorts,
    private readonly host: CrossEngineForkHost
  ) {}

  public async fork(source: Session, { target, anchor, into }: ForkTo, progress: ForkProgress): Promise<Session> {
    const carry = this.ports.carry
    if (!carry || !carryTargets(sessionEngine(source)).includes(target)) throw new ForkRefused(`Forking onto ${ENGINE_NAME[target]} isn’t available.`, 'unsupported')
    progress.stage = 'gate'
    const reason = await new EngineGate(this.ports).unavailable(target)
    if (reason) throw new ForkRefused(`Can’t fork onto ${ENGINE_NAME[target]}: ${UNAVAILABLE_WHY[reason]}.`, reason)
    const fork = forkOnto(source, target, Date.now(), into)
    const from = source.agentSessionId
      ? { engine: sessionEngine(source), agentSessionId: source.agentSessionId, cwd: sessionRoot(source), anchor }
      : undefined
    progress.stage = 'carry'
    const carried = from ? await this.carry(carry, from, fork, target) : undefined
    if (carried) {
      fork.agentSessionId = asAgentSessionId(carried.agentSessionId)
      const { turns, summary, omitted } = carried
      fork.carried = { engine: sessionEngine(source), sessionId: source.id, title: source.title, turns, summary, omitted }
    }
    this.ports.sessionStore.upsertSession(fork)
    if (carried) {
      progress.stage = 'name'
      await this.ports.transcripts.renameAgentSession(carried.agentSessionId, fork.title, sessionRoot(fork))
    }
    slog.info(
      `[${fork.id.slice(0, 8)}] forked ${source.id.slice(0, 8)} onto ${target} at ${anchor?.slice(0, 8) ?? 'its end'}: ` +
        (carried ? `${carried.turns} turns carried, ${carried.omitted} omitted` : 'nothing to carry (fresh session)')
    )
    return fork
  }

  private async carry(carry: EngineCarry, source: CarryRequest['source'], fork: Session, target: AgentEngine): Promise<CarriedConversation | undefined> {
    const agentSessionId = randomUUID()
    fork.agentSessionId = asAgentSessionId(agentSessionId)
    this.ports.sessionStore.upsertSession(fork)
    try {
      const carried = await carry.into(target, { source, seed: { ...this.host.carrySeedParams(fork), agentSessionId } })
      if (!carried) delete fork.agentSessionId
      return carried
    } catch (e) {
      this.ports.sessionStore.deleteSession(fork.id)
      await this.ports.transcripts.deleteTranscript(sessionRoot(fork), agentSessionId)
      throw e
    }
  }
}
