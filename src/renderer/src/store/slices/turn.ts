// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ModelId, ModelReroute, RewindFileRestore, SteerTraits } from '@shared/protocol'
import type { CompactMeta, QueuedPrompt, SessionUsage, State, ThreadItem } from '../types'
import { nextId, settleSteerRow, truncateThread } from '../helpers'
import { returnToComposer, userPrompt } from '../composer-return'
import type { Slice } from './kit'
import { jumpOnNextSend } from './thread-snap'
import { trace } from '../../components/lib/trace'
import { sendPrompt, type SendPayload } from './turn-send'
import { compactImpl, refreshUsageImpl } from './turn-context'
import { beginUnsend, unsendableTurn, type StopBeatState } from './turn-unsend'
import { steerActions, type SteerActions } from './turn-steer'
import { gateAnswers, type GateAnswers } from './turn-gate-answers'
import type { RunPhase } from '../run-phase'
import { turnRunning } from '../session-status'
import { capsOf } from '@shared/engines'
import { sessionEngineOf } from '../context-window'
import { getT } from '../../i18n'

const api = window.api
const log = trace('store')

export interface TurnSlice extends StopBeatState, SteerActions, GateAnswers {
  usage: Record<string, SessionUsage>
  runMeta: Record<
    string,
    {
      startedAt: number
      outChars: number
      tokens?: number | undefined
      heldThinking?: { itemId: string; tokens: number } | undefined
      idleCompact?: true | undefined
    }
  >
  turnWork: Record<
    string,
    {
      durationMs: number
      tokens: number
      model?: ModelId | undefined
      fallback?: boolean | undefined
      rerouted?: ModelReroute | undefined
    }
  >
  steerPayloads: Record<string, Record<string, QueuedPrompt>>
  steerTraits: Record<string, SteerTraits>
  runPhase: Record<string, RunPhase>
  lastCompaction: Record<string, CompactMeta & { at: number }>
  rewindAsk: string | null

  sendComposed(payload: SendPayload): Promise<void>
  askRewind(itemId: string | null): void
  rewindTo(sessionId: string, itemId: string, restore?: { reverted: number; removed: number }): Promise<void>
  finishSteerFold(sessionId: string, clientMsgId: string): void
  interrupt(sessionId: string): Promise<void>
  compact(sessionId: string): Promise<void>
  refreshUsage(sessionId: string): Promise<void>
}

export const createTurnSlice: Slice<TurnSlice> = (set, get) => ({
  usage: {},
  runMeta: {},
  turnWork: {},
  steerPayloads: {},
  steerTraits: {},
  runPhase: {},
  lastCompaction: {},
  rewindAsk: null,
  unsending: {},
  freshStop: {},
  ...steerActions(set, get),
  ...gateAnswers(set, get),

  sendComposed: (payload) => sendPrompt(set, get, payload),
  askRewind: (rewindAsk) => set({ rewindAsk }),

  async rewindTo(id, itemId, restore) {
    const trusted = get().sessionTrusted(id)
    if (trusted !== true && !(await trusted)) return
    if (turnRunning(get(), id)) return
    const items = get().threads[id] ?? []
    const idx = items.findIndex((it) => it.id === itemId)
    if (idx < 0) return
    const target = items[idx]
    if (!target || target.role !== 'user' || !target.checkpointUuid) return
    let fileRestore: RewindFileRestore | undefined
    try {
      if (restore) ({ fileRestore } = await api.rewindSession(id, target.checkpointUuid, true))
      else await api.rewindSession(id, target.checkpointUuid)
    } catch (err) {
      log.error('rewind.err', { sid: id, err: err instanceof Error ? err.message : String(err) })
      get().flashHint(getT()('chrome.session.rewindFailed'), 4000)
      return
    }
    returnToComposer(get, id, userPrompt(target))
    set((s) => ({ threads: truncateThread(s.threads, id, idx), ...jumpOnNextSend(s, id) }))
    const [, measured] = await Promise.all([get().reloadHistory(id), refreshUsageImpl(set, id)])
    if (!measured) set((s) => withNoContext(s, id))
    if (restore) set((s) => appendRewound(s, id, items.slice(0, idx), fileRestore === 'restored' ? restore : undefined))
  },

  async interrupt(id) {
    const turn = turnRunning(get(), id) && capsOf(sessionEngineOf(get(), id)).unsend ? unsendableTurn(get().threads[id] ?? []) : undefined
    if (turn) beginUnsend(set, get, id, turn)
    log('interrupt', { sid: id, unsend: !!turn })
    await api.interrupt(id, turn ? { unsend: true } : undefined)
  },

  finishSteerFold: (sessionId, clientMsgId) => {
    log('finishSteerFold', { sid: sessionId, clientMsgId })
    set((s) => settleSteerRow(s, sessionId, clientMsgId))
  },

  compact: (sessionId) => compactImpl(set, get, sessionId),
  refreshUsage: async (sessionId) => void (await refreshUsageImpl(set, sessionId))
})

function withNoContext(s: State, sid: string): Partial<State> {
  const prev = s.usage[sid]
  return prev ? { usage: { ...s.usage, [sid]: { ...prev, contextTokens: 0, percentage: 0 } } } : {}
}

function appendRewound(
  s: State,
  sid: string,
  kept: ThreadItem[],
  restored: { reverted: number; removed: number } | undefined
): Partial<State> {
  const turn = kept.filter((it) => it.role === 'user' && !it.steeredIn).length
  const mark: ThreadItem = { id: nextId(), role: 'rewound', turn, restored }
  return { threads: { ...s.threads, [sid]: [...(s.threads[sid] ?? []), mark] } }
}
