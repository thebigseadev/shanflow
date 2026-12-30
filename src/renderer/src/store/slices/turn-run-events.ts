// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { beginSteerFold, prefersReducedMotion, returnSteer, settleSteerRow } from '../helpers'
import type { PermissionMode } from '@shared/protocol'
import { bareCommand } from '@shared/slash-commands'
import type { State } from '../types'
import type { EventHandlers } from './kit'
import { trace } from '../../components/lib/trace'
import { resolveForecast } from './composer'
import { appendItem } from '../thread-ops'
import { settleIdlePatch } from '../run-end'
import { patchPhase } from '../run-phase'
import { statusPatch } from '../session-status'
import { afterIdle } from './turn-terminal-events'
import { keyFoldedSteer } from '../steer-state'

const evlog = trace('event')

function notePatch(s: State, sid: string, note: { commandsUnasked: PermissionMode } | { folderNotAdded: true }): Partial<State> {
  const items = s.threads[sid] ?? []
  const last = items.at(-1)
  return last?.role === 'user' ? { threads: { ...s.threads, [sid]: items.with(-1, { ...last, ...note }) } } : {}
}

export const runEvents: EventHandlers<
  'status' | 'turn.started' | 'api.retry' | 'api.requesting' | 'steer.folded' | 'steer.returned'
> = {
  'status': (set, get, e) => {
    const sid = e.sessionId
    evlog('status', { sid, status: e.status })
    const before = get()
    const ended = e.status === 'idle' || (!!e.atRest && !!before.runMeta[sid])
    set((s) => ({
      ...statusPatch(s, sid, e.status),
      ...(ended ? settleIdlePatch(s, sid) : {}),
      ...(e.status === 'idle' || e.status === 'running' ? {} : patchPhase(s, sid, { clearingContext: undefined }))
    }))
    if (ended) afterIdle(get, sid, before)
  },

  'turn.started': (set, get, e) => {
    const sid = e.sessionId
    evlog('turn.started', { sid, wake: !!e.wake })
    if (e.wake) appendItem(set, sid, { id: e.turnId, role: 'wake', tasks: e.wake, at: Date.now() })
    const { steerTraits: traits, commandsUnasked } = e
    if (commandsUnasked) set((s) => notePatch(s, sid, { commandsUnasked }))
    if (e.folderNotAdded) set((s) => notePatch(s, sid, { folderNotAdded: true }))
    if (traits) set((s) => ({ steerTraits: { ...s.steerTraits, [sid]: traits } }))
    set((s) => {
      const resolved = resolveForecast(s, sid)
      const { [sid]: _handoff, ...bgHandoffs } = s.bgHandoffs
      const compacted = s.runMeta[sid]?.idleCompact && s.runPhase[sid]?.turnDone
      return s.runMeta[sid] && !compacted
        ? { ...resolved, bgHandoffs }
        : {
            ...resolved,
            bgHandoffs,
            runMeta: {
              ...s.runMeta,
              [sid]: {
                startedAt: e.startedAt ?? Date.now(),
                outChars: 0,
                tokens: 0
              }
            }
          }
    })
    set((s) => patchPhase(s, sid, { turnDone: undefined }))
  },

  'api.retry': (set, _get, e) => {
    const sid = e.sessionId
    const resetsAt = e.resetsAt === undefined ? {} : { resetsAt: e.resetsAt }
    set((s) => patchPhase(s, sid, { retrying: { attempt: e.attempt, max: e.maxRetries, ...resetsAt } }))
  },

  'api.requesting': (set, _get, e) => {
    const sid = e.sessionId
    set((s) => patchPhase(s, sid, { apiWait: { since: Date.now() } }))
  },

  'steer.folded': (set, get, e) => {
    evlog('steer.folded', { sid: e.sessionId, clientMsgId: e.clientMsgId })
    const { promptId } = e
    if (promptId) set((s) => keyFoldedSteer(s, e.sessionId, e.clientMsgId, promptId))
    const beat = get().activeId === e.sessionId && !prefersReducedMotion()
    set((s) =>
      beat ? beginSteerFold(s, e.sessionId, e.clientMsgId) : settleSteerRow(s, e.sessionId, e.clientMsgId)
    )
  },

  'steer.returned': (set, get, e) => {
    const { sessionId: sid, clientMsgId } = e
    evlog('steer.returned', { sid, clientMsgId })
    const released = get().releasedPrompt[sid]
    const commandFailed = released?.id === clientMsgId && !!bareCommand(released.prompt.text)
    if (commandFailed) set((s) => patchPhase(s, sid, { awaitingCompact: undefined, clearingContext: undefined }))
    set((s) => returnSteer(s, sid, clientMsgId))
  }
}
