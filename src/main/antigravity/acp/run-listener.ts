// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionMode } from '@shared/protocol'
import type { QuestionAnchor, StartTurnParams } from '../../ports'
import { workspacesOf } from '../conversation'
import type { AcpNormalizer } from './normalize'
import { AcpPermissions, type PermissionHost } from './permissions'
import { answerElicitation } from './elicitation'
import { ReadFence } from './read-fence'
import type { Live } from './run-deps'
import type { AcpListener } from './sessions'
import type { AcpCloseReason } from './wire/connection'

export interface ListenerHost {
  readonly params: StartTurnParams
  readonly turnId: string
  readonly normalizer: AcpNormalizer
  readonly signal: AbortSignal
  readonly home: string
  mode(): PermissionMode
  runEarly: PermissionHost['runEarly']
  accepted(live: Live): void
  nextQuestionId(): string
  lost(why: AcpCloseReason): void
}

export function runListener(host: ListenerHost, live: Live): AcpListener {
  const permissions = permissionsOf(host, live)
  return {
    update: (u) => {
      host.accepted(live)
      live.pipeline.accept(u)
    },
    request: async (req, signal) => {
      if (req.method === 'session/request_permission') return { outcome: await permissions.answer(req.params, signal) }
      return answerElicitation(req.params, { askUserInput: host.params.askUserInput, signal: AbortSignal.any([signal, host.signal]), anchor: anchorOf(host), id: host.nextQuestionId() })
    },
    closed: (why) => host.lost(why)
  }
}

const anchorOf = (host: ListenerHost): QuestionAnchor => ({ turnId: host.turnId, afterItemId: host.normalizer.lastItemId })

function permissionsOf(host: ListenerHost, { session, pipeline }: Live): AcpPermissions {
  const { params, normalizer } = host
  const [roots, { toolNames }] = [workspacesOf(params), session.profile]
  return new AcpPermissions({
    sessionId: params.sessionId,
    turnId: host.turnId,
    cwd: params.cwd,
    roots,
    toolNames,
    review: params.review && new ReadFence(roots, toolNames, host.home),
    looksFreely: params.looksFreely,
    signal: host.signal,
    mode: () => host.mode(),
    requestPermission: (r) => params.requestPermission({ ...r, anchor: anchorOf(host), ...(session.shared ? { foreign: true } : {}) }),
    commandApproved: (id) => pipeline.commands.approved(id),
    known: (id) => pipeline.known(id),
    itemIdOf: (id) => normalizer.itemIdOfHook(id),
    denied: (call) => pipeline.denied(call),
    runEarly: (tool, signal) => host.runEarly(tool, signal)
  })
}
