// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { QueueItemView } from '@shared/protocol'
import type { QueuedPrompt, State } from '../types'
import { userBubble } from '../steer-state'
import { returnToComposer } from '../composer-return'
import { trace } from '../../components/lib/trace'
import { refreshConversations } from './messaging'
import { requestSnap } from './thread-snap'
import { ownText, showUserRow } from './user-row'
import { commandRun } from './turn-context'
import { onTrust } from './folder-trust'
import type { EventHandlers, Slice, StoreGet, StoreSet } from './kit'

const api = window.api
const log = trace('store')

export interface QueueSlice {
  queueView: Record<string, { items: QueueItemView[]; paused: boolean; held?: boolean }>
  queuedPayloads: Record<string, Record<string, QueuedPrompt>>
  releasedPrompt: Record<string, { id: string; prompt: QueuedPrompt }>

  removeQueued(sessionId: string, clientMsgId: string): void
  editQueued(sessionId: string, clientMsgId: string): void
  sendQueuedNow(sessionId: string, clientMsgId: string): Promise<void>
  reorderQueue(sessionId: string, orderedIds: string[]): void
  setQueuePaused(sessionId: string, paused: boolean): void
  deliverInbound(sessionId: string, id: string): Promise<void>
  declineInbound(sessionId: string, id: string): void
}

export const createQueueSlice: Slice<QueueSlice> = (set, get) => ({
  queueView: {},
  queuedPayloads: {},
  releasedPrompt: {},

  declineInbound: (sessionId, id) => {
    log('declineInbound', { sid: sessionId, id })
    api.declineInbound(sessionId, id)
  },

  removeQueued: (sessionId, clientMsgId) => {
    log('removeQueued', { sid: sessionId, clientMsgId })
    set((s) => dropQueued(s, sessionId, clientMsgId))
    api.removeQueued(sessionId, clientMsgId)
  },

  editQueued: (sessionId, clientMsgId) => editQueued(get, sessionId, clientMsgId),

  sendQueuedNow: async (sessionId, clientMsgId) => {
    log('sendQueuedNow', { sid: sessionId, clientMsgId })
    await api.sendQueuedNow(sessionId, clientMsgId)
  },

  reorderQueue: (sessionId, orderedIds) => {
    log('reorderQueue', { sid: sessionId, n: orderedIds.length })
    set((s) => {
      const view = s.queueView[sessionId]
      if (!view) return s
      const byId = new Map(view.items.map((it) => [it.id, it]))
      const items = orderedIds.filter((id) => byId.has(id)).map((id) => byId.get(id) as QueueItemView)
      for (const it of view.items) if (!byId.has(it.id) || !orderedIds.includes(it.id)) items.push(it)
      return { queueView: { ...s.queueView, [sessionId]: { ...view, items } } }
    })
    api.reorderQueue(sessionId, orderedIds).catch(() => {})
  },

  deliverInbound: async (sessionId, id) => {
    log('deliverInbound', { sid: sessionId, id })
    await api.deliverInbound(sessionId, id)
  },

  setQueuePaused: (sessionId, paused) => {
    onTrust(paused || get().sessionTrusted(sessionId), () => {
      log('setQueuePaused', { sid: sessionId, paused })
      set((s) => {
        const view = s.queueView[sessionId] ?? { items: [], paused: false }
        return { queueView: { ...s.queueView, [sessionId]: { ...view, paused } } }
      })
      api.setQueuePaused(sessionId, paused).catch(() => {})
    })
  }
})

export function showQueued(set: StoreSet, sid: string, clientMsgId: string, prompt: QueuedPrompt): void {
  const { text, images, files, mention, pageNotes } = prompt
  log('enqueue', { sid, clientMsgId })
  set((s) => {
    const view = s.queueView[sid] ?? { items: [], paused: false }
    const row: QueueItemView = {
      id: clientMsgId,
      kind: 'own',
      text,
      hasImages: !!images?.length || !!pageNotes?.images.length,
      hasFiles: !!files?.length,
      ...(mention ? { mention } : {})
    }
    return {
      queueView: { ...s.queueView, [sid]: { ...view, items: [...view.items, row] } },
      ...keepQueued(s, sid, clientMsgId, prompt)
    }
  })
  set((s) => requestSnap(s, sid))
}

export function keepQueued(s: State, sid: string, clientMsgId: string, prompt: QueuedPrompt): Partial<State> {
  return { queuedPayloads: { ...s.queuedPayloads, [sid]: { ...(s.queuedPayloads[sid] ?? {}), [clientMsgId]: prompt } } }
}

export function dropQueued(s: State, sid: string, clientMsgId: string): Partial<State> {
  const view = s.queueView[sid]
  const { [clientMsgId]: _drop, ...payloads } = s.queuedPayloads[sid] ?? {}
  return {
    queueView: view
      ? { ...s.queueView, [sid]: { ...view, items: view.items.filter((it) => it.id !== clientMsgId) } }
      : s.queueView,
    queuedPayloads: { ...s.queuedPayloads, [sid]: payloads }
  }
}

function editQueued(get: StoreGet, sessionId: string, clientMsgId: string): void {
  const prompt = get().queuedPayloads[sessionId]?.[clientMsgId]
  const text = get().queueView[sessionId]?.items.find((it) => it.id === clientMsgId)?.text ?? ''
  log('editQueued', { sid: sessionId, clientMsgId, doc: !!prompt?.doc })
  returnToComposer(get, sessionId, { ...prompt, text })
  get().removeQueued(sessionId, clientMsgId)
}

const ownRowIds = (items: QueueItemView[]): Set<string> =>
  new Set(items.filter((it) => it.kind === 'own').map((it) => it.id))

const ownRow = (row: QueueItemView): QueueItemView => ({ ...row, text: ownText(row.text).text })

export const queueEvents: EventHandlers<'queue.state' | 'queue.injected'> = {
  'queue.state': (set, _get, e) => {
    const sid = e.sessionId
    log('queue.state', { sid, items: e.items.length, paused: e.paused, held: e.held })
    set((s) => {
      const ownIds = ownRowIds(e.items)
      const knownIds = ownRowIds(s.queueView[sid]?.items ?? [])
      const dropped = (cid: string): boolean => knownIds.has(cid) && !ownIds.has(cid)
      const prev = s.queuedPayloads[sid] ?? {}
      const payloads: Record<string, (typeof prev)[string]> = {}
      for (const [cid, p] of Object.entries(prev)) if (!dropped(cid)) payloads[cid] = p
      return {
        queueView: { ...s.queueView, [sid]: { items: e.items.map(ownRow), paused: e.paused, held: e.held } },
        queuedPayloads: { ...s.queuedPayloads, [sid]: payloads }
      }
    })
  },

  'queue.injected': (set, get, e) => {
    const sid = e.sessionId
    log('queue.injected', { sid, clientMsgId: e.clientMsgId, steer: !!e.steer, command: e.command })
    const { command } = e
    if (command) {
      get().restorePageNotes(get().queuedPayloads[sid]?.[e.clientMsgId]?.pageNotes)
      const released = { id: e.clientMsgId, prompt: { text: e.text } }
      return set((s) => ({ ...dropQueued(s, sid, e.clientMsgId), ...commandRun(s, sid, command), releasedPrompt: { ...s.releasedPrompt, [sid]: released } }))
    }
    const cached = get().queuedPayloads[sid]?.[e.clientMsgId] ?? e.attachments
    const { text, terminalOutput } = ownText(e.text)
    const inFlight = !!e.steer
    const bubble = userBubble(e.clientMsgId, { ...cached, text, terminalOutput }, inFlight)
    const payload = { ...cached, text: e.text }
    showUserRow(set, get, sid, { row: e.answer ? { ...bubble, answer: e.answer } : bubble, steer: inFlight ? payload : undefined })
    set((s) => {
      const { [e.clientMsgId]: _drop, ...payloads } = s.queuedPayloads[sid] ?? {}
      const releasedPrompt = { ...s.releasedPrompt, [sid]: { id: e.clientMsgId, prompt: payload } }
      return { queuedPayloads: { ...s.queuedPayloads, [sid]: payloads }, releasedPrompt }
    })
    refreshConversations(get, sid)
  }
}
