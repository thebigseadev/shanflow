// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { stoppedId } from './terminal-notice'
import type { AgentEvent } from '@shared/protocol'
import { logger } from '../platform/logger'
import type { StartTurnParams } from '../ports'
import type { RequestsHost, SteerHost, SubAgentsHost, SubAgentsPort } from './features'
import type { LiveNormalizer } from './normalize'
import type { CodexServerHandle } from './server/supervisor'
import type { StopHost } from './stop'
import type { CodexRunDeps } from './run-deps'
import type { TurnFrames } from './turn-frames'

export const TERMINAL_WAIT_MS = 5_000
export const TURN_ID_WAIT_MS = 10_000
export const SERVER_LOST = 'Codex stopped unexpectedly'

export interface RunResult {
  needsContinue: boolean
  compacted: boolean
  deliberatelyEnded: boolean
}

export const runResult = (compacted: boolean): RunResult => ({ needsContinue: false, compacted, deliberatelyEnded: true })

export interface RunFlags {
  readonly latched: boolean
  readonly ended: boolean
  readonly silent: boolean
}

export interface RunCore {
  readonly sessionId: string
  readonly turnId: string
  readonly cwd: string
  readonly deps: CodexRunDeps
  readonly params: StartTurnParams
  frames(): TurnFrames
  normalizer(): LiveNormalizer
  emit(e: AgentEvent): void
  flushDeltas(): void
  latchStop(): void
  flags(): RunFlags
  threadId(): string | undefined
  server(): CodexServerHandle | undefined
  codexTurnId(): Promise<string | undefined>
  codexTurnIdWithin(ms: number): Promise<string | undefined>
  anchor(): string | undefined
}

const live = (f: RunFlags): boolean => !f.latched && !f.ended && !f.silent

const withAnchor = (e: AgentEvent, anchor: string | undefined): AgentEvent =>
  e.type === 'turn.interrupted' && anchor !== undefined ? { ...e, checkpointUuid: anchor, itemId: stoppedId(anchor) } : e

export function stopHost(core: RunCore, sub: Pick<SubAgentsPort, 'openCards' | 'settleStopped'>): StopHost {
  const { deps, params } = core
  return {
    sessionId: core.sessionId,
    turnId: core.turnId,
    ledger: deps.ledger,
    reaper: deps.reaper,
    latchStop: () => core.latchStop(),
    emit: (e) => core.emit(withAnchor(e, core.anchor())),
    codexTurnId: () => core.codexTurnIdWithin(TURN_ID_WAIT_MS),
    threadId: () => core.threadId(),
    childTurns: () => core.frames().childTurns(),
    runThreads: () => core.frames().runThreads(),
    openCards: () => [...core.normalizer().openCards(), ...sub.openCards()],
    unsettledCards: () => core.normalizer().unsettledCards(),
    keepPartial: () => core.normalizer().keepPartial(params.onInterruptedPartial),
    server: () => core.server(),
    markUnloaded: (threadId) => deps.loaded.unmark(threadId),
    terminal: () => core.frames().terminal(TERMINAL_WAIT_MS),
    completions: (itemIds, timeoutMs) => core.frames().completions(itemIds, timeoutMs),
    lateStarts: (known, timeoutMs) => core.frames().lateStarts(known, timeoutMs),
    afterSettle: () => sub.settleStopped(),
    childTurnsEnded: (threads, timeoutMs) => core.frames().childTurnsEnded(threads, timeoutMs)
  }
}

export function requestsHost(core: RunCore): RequestsHost {
  const { deps, params } = core
  const ask = params.askUserInput
  return {
    sessionId: core.sessionId,
    cwd: core.cwd,
    items: deps.items,
    requestPermission: params.requestPermission,
    askUserInput:
      ask &&
      ((questions, toolUseId, signal, anchor) => {
        core.flushDeltas()
        return ask(questions, toolUseId, signal, anchor)
      }),
    elicit: params.elicit,
    onAutoDenied: params.onAutoDenied,
    emit: (e) => core.emit(e),
    rootThreadId: () => core.threadId(),
    generation: () => core.server()?.generation,
    accepting: () => live(core.flags()),
    serverLive: () => !deps.disposing() && core.server() !== undefined
  }
}

export function steerHost(core: RunCore): SteerHost {
  return {
    sessionId: core.sessionId,
    cwd: core.cwd,
    threadId: () => core.threadId(),
    server: () => core.server(),
    codexTurnId: () => core.codexTurnId(),
    steerable: () => live(core.flags()) && !core.frames().parentEnded(),
    emit: (e) => core.emit(e)
  }
}

export function subAgentsHost(core: RunCore, run: Pick<SubAgentsHost, 'stopSubtree' | 'reported'>): SubAgentsHost {
  return {
    sessionId: core.sessionId,
    turnId: core.turnId,
    cwd: core.cwd,
    ledger: core.deps.ledger,
    known: core.deps.children,
    rootThreadId: () => core.threadId(),
    emit: (e) => core.emit(e),
    server: () => core.server(),
    latched: () => core.flags().latched,
    liveChildTurns: () => core.frames().childTurns(),
    ...run
  }
}

export function guarded(sessionId: string, callback: string, call: () => void): void {
  try {
    call()
  } catch (err) {
    logger('codex/turn').error(`[${sessionId.slice(0, 8)}] ${callback} threw`, err)
  }
}
