// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, PermissionDecision } from '@shared/protocol'
import { DEFAULT_MODEL } from '@shared/protocol'
import type { MessageKey } from '@shared/i18n'
import { isConfigCommand, isLoopCommand } from '@shared/slash-commands'
import { answerOnComputer } from '../../computer-only'
import { mainT } from '../../i18n/main-translator'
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
  const tell = (id: string, key: MessageKey): void => {
    ports.remoteBridge?.appNotice(id, mainT().t(key))
    if (!engine.isRunning(id)) ports.remoteBridge?.sendResult(id)
  }
  const host: RemoteSyncHost = {
    modelFor: (id) => {
      const session = ports.sessionStore.getSession(id)
      return session ? config.effectiveOptions(session).model : DEFAULT_MODEL
    },
    isRunning: (id) => engine.isRunning(id),
    openGates: (id) => gates.openPermissionRequests(id),
    deliverInbound: (id, text, clientMsgId, attachmentLost) => {
      if (isLoopCommand(text)) return tell(id, 'main.remote.loopRefused')
      if (isConfigCommand(text)) return tell(id, 'main.remote.configRefused')
      void engine.sendPrompt(id, text, {}, { clientMsgId, origin: 'remote' }).then(
        () => {
          if (attachmentLost) tell(id, 'main.remote.attachmentNotSent')
        },
        (err: unknown) => {
          rlog.warn(`inbound mobile prompt refused for ${id.slice(0, 8)}: ${String(err)}`)
          tell(id, 'main.remote.notSent')
        }
      )
    },
    tellNotSent: (id) => tell(id, 'main.remote.notSent'),
    answerPermission: (id, requestId, decision) => {
      const card = gates.permissionRequest(requestId)
      if (!card || gates.sessionOfPermission(requestId) !== id) return
      if (card.kind === 'plan') return answerPlan(plans, requestId, decision)
      if (decision !== 'deny' && answerOnComputer(card)) return tell(id, 'main.remote.answerRefused')
      gates.answerPermissionFrom(id, requestId, decision)
    },
    interrupt: (id) => void engine.interrupt(id),
    setModel: (id, model) => ports.settings.saveSessionOptions(id, { model })
  }
  return new RemoteSyncCoordinator(emit, ports, host)
}

function answerPlan(plans: PlanDecisionCoordinator, requestId: string, decision: PermissionDecision): void {
  plans.answerPlanDecision(requestId, decision === 'deny' ? { kind: 'keep-planning' } : { kind: 'approve', mode: 'default' })
}
