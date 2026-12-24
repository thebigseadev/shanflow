// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, PermissionDecision } from '@shared/protocol'
import { DEFAULT_MODEL } from '@shared/protocol'
import { logger } from '../../platform/logger'
import type { Ports } from '../../ports'
import type { GateRegistry } from '../gates/gate-registry'
import type { PlanDecisionCoordinator } from '../plan/plan-decision-coordinator'
import type { TurnConfigResolver } from '../turn/turn-config'
import type { TurnEngine } from '../turn/turn-engine'
import { RemoteSyncCoordinator, type RemoteSyncHost } from './remote-sync-coordinator'

export type { RemoteSyncCoordinator }

const rlog = logger('session/remote-sync')

interface RemoteSyncWiring {
  readonly emit: (event: AgentEvent) => void
  readonly ports: Ports
  readonly config: TurnConfigResolver
  readonly gates: GateRegistry
  readonly plans: PlanDecisionCoordinator
  readonly engine: TurnEngine
}

export function buildRemoteSync(wiring: RemoteSyncWiring): RemoteSyncCoordinator {
  const { emit, ports, config, gates, plans, engine } = wiring
  const host: RemoteSyncHost = {
    modelFor: (id) => {
      const session = ports.sessionStore.getSession(id)
      return session ? config.effectiveOptions(session).model : DEFAULT_MODEL
    },
    isRunning: (id) => engine.isRunning(id),
    openGates: (id) => gates.openPermissionRequests(id),
    deliverInbound: (id, text, clientMsgId) => {
      void engine
        .sendPrompt(id, text, {}, { clientMsgId, origin: 'remote' })
        .catch((err: unknown) => rlog.warn(`inbound mobile prompt refused for ${id.slice(0, 8)}: ${String(err)}`))
    },
    answerPermission: (id, requestId, decision) => answerFromPhone(gates, plans, { id, requestId, decision }),
    interrupt: (id) => void engine.interrupt(id),
    setModel: (id, model) => ports.settings.saveSessionOptions(id, { model })
  }
  return new RemoteSyncCoordinator(emit, ports, host)
}

interface PhoneAnswer {
  readonly id: string
  readonly requestId: string
  readonly decision: PermissionDecision
}

function answerFromPhone(gates: GateRegistry, plans: PlanDecisionCoordinator, answer: PhoneAnswer): void {
  const { id, requestId, decision } = answer
  if (gates.sessionOfPermission(requestId) !== id) return
  if (gates.permissionKindOf(requestId) === 'plan') {
    plans.answerPlanDecision(
      requestId,
      decision === 'deny' ? { kind: 'keep-planning' } : { kind: 'approve', mode: 'default' }
    )
    return
  }
  gates.answerPermissionFrom(id, requestId, decision)
}
