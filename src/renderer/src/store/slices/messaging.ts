// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChatMessage, ConversationSummary } from '@shared/protocol'
import { appendItem, mapThreads, nextId } from '../helpers'
import { openSendCard, placeSendRecord } from '../send-receipt'
import { trackSteer, userBubble } from '../steer-state'
import { trace } from '../../components/lib/trace'
import type { EventHandlers, Slice, StoreGet } from './kit'
import type { ThreadItem } from '../thread-types'
import { answerCard } from '../answer-card'
import { requestSnap } from './thread-snap'

const api = window.api
const log = trace('store')

type DisambItem = Extract<ThreadItem, { role: 'disambiguate' }>
type ConfirmItem = Extract<ThreadItem, { role: 'confirm' }>

export function seedSendTrust(
  prev: Record<string, { all: boolean; targets: string[] }>,
  sessions: { id: string; trustedSendTargets?: string[] }[]
): Record<string, { all: boolean; targets: string[] }> {
  let next: Record<string, { all: boolean; targets: string[] }> | undefined
  for (const s of sessions) {
    const targets = s.trustedSendTargets
    if (targets && targets.length && !(s.id in prev)) {
      next ??= { ...prev }
      next[s.id] = { all: false, targets }
    }
  }
  return next ?? prev
}

export function refreshConversations(get: StoreGet, sid: string): void {
  if (get().activeId !== sid) return
  get().loadConversations(sid)
  const peer = get().focusedPeerId
  if (peer) get().loadChatHistory(sid, peer)
}

export interface MessagingSlice {
  inbox: Record<string, number>
  inboxPeers: Record<string, Record<string, number>>
  sendTrust: Record<string, { all: boolean; targets: string[] }>
  conversations: Record<string, ConversationSummary[]>
  chatHistory: Record<string, ChatMessage[]>
  focusedPeerId: string | null

  answerDisambiguation(requestId: string, targetSessionId: string | null): Promise<void>
  answerSendConfirm(requestId: string, send: boolean, trust?: boolean, editedBody?: string): Promise<void>
  retractSend(sessionId: string, sendId: string): Promise<void>
  setSendTrust(sessionId: string, all: boolean, targets: string[]): void
  loadConversations(sessionId: string): Promise<void>
  loadChatHistory(sessionId: string, peerId: string): Promise<void>
  openFocusedConv(peerId: string): void
  closeFocusedConv(): void
  markPeerRead(peerId: string): void
}

export const createMessagingSlice: Slice<MessagingSlice> = (set, get) => ({
  inbox: {},
  inboxPeers: {},
  sendTrust: {},
  conversations: {},
  chatHistory: {},
  focusedPeerId: null,

  async answerDisambiguation(requestId, targetSessionId) {
    log('answerDisambiguation', { requestId, chosen: targetSessionId })
    await answerCard(
      set,
      (it): it is DisambItem => it.role === 'disambiguate' && it.requestId === requestId && it.status === 'pending',
      (it) => ({ ...it, status: 'done' }),
      () => api.answerDisambiguation(requestId, targetSessionId)
    )
  },

  async answerSendConfirm(requestId, send, trust, editedBody) {
    log('answerSendConfirm', { requestId, send, trust, edited: !!editedBody })
    await answerCard(
      set,
      (it): it is ConfirmItem => it.role === 'confirm' && it.requestId === requestId && it.status === 'pending',
      (it) => ({ ...it, status: send ? 'sent' : 'cancelled' }),
      () => api.answerSendConfirm(requestId, send, trust, editedBody)
    )
  },

  async retractSend(sessionId, sendId) {
    log('retractSend', { sessionId, sendId })
    const ok = await api.retractSend(sendId)
    set((s) => ({ threads: mapThreads(s.threads, (it) =>
      it.role === 'sent' && it.sendId === sendId
        ? { ...it, ...(ok ? { retracted: true } : { retractFailed: true }) }
        : it
    ) }))
  },

  setSendTrust(sessionId, all, targets) {
    set((s) => ({ sendTrust: { ...s.sendTrust, [sessionId]: { all, targets } } }))
    api.setSendTrust(sessionId, all, targets).catch(() => {})
  },

  async loadConversations(sessionId) {
    const list = await api.listConversations(sessionId)
    set((s) => ({ conversations: { ...s.conversations, [sessionId]: list } }))
  },

  async loadChatHistory(sessionId, peerId) {
    const messages = await api.getChatHistory(sessionId, peerId)
    set((s) => ({
      chatHistory: { ...s.chatHistory, [`${sessionId}::${peerId}`]: messages }
    }))
  },

  openFocusedConv(peerId) {
    const active = get().activeId
    if (!active) return
    set({ focusedPeerId: peerId })
    get().loadChatHistory(active, peerId)
    get().markPeerRead(peerId)
  },

  closeFocusedConv() {
    set({ focusedPeerId: null })
  },

  markPeerRead(peerId) {
    const active = get().activeId
    if (!active) return
    const unread = get().inboxPeers[active]?.[peerId] ?? 0
    if (unread === 0) return
    set((s) => ({
      inboxPeers: { ...s.inboxPeers, [active]: { ...s.inboxPeers[active], [peerId]: 0 } },
      inbox: { ...s.inbox, [active]: Math.max(0, (s.inbox[active] ?? 0) - unread) }
    }))
    api.markRead(active, peerId).catch(() => {})
  }
})

export const messagingEvents: EventHandlers<
  | 'inbox'
  | 'message.injected'
  | 'message.sent'
  | 'message.blocked'
  | 'message.declined'
  | 'message.disambiguate'
  | 'message.confirm'
  | 'sendTrust.changed'
> = {
  inbox: (set, get, e) => {
    const active = get().activeId
    const counts = { ...e.counts }
    const peers: Record<string, Record<string, number>> = {}
    for (const [id, byPeer] of Object.entries(e.peers)) peers[id] = { ...byPeer }
    if (active) {
      counts[active] = 0
      if (peers[active]) peers[active] = {}
    }
    set({ inbox: counts, inboxPeers: peers })
  },

  'message.injected': (set, get, e) => {
    const sid = e.sessionId
    log('message.injected', { sid, from: e.from, steer: !!e.steer })
    const cid = e.steer ? e.clientMsgId : undefined
    appendItem(set, sid, {
      ...userBubble(e.clientMsgId ?? nextId(), { text: e.body }, !!cid),
      from: e.from,
      ...(e.title ? { title: e.title } : {}),
      ...(e.needsResponse !== undefined ? { needsResponse: e.needsResponse } : {}),
      ...(e.delivery ? { delivery: e.delivery } : {}),
      ...(e.nest ? { nest: e.nest } : {}),
      ...(e.board ? { board: e.board } : {})
    })
    if (!e.nest || e.nest.kind === 'brief') set((s) => requestSnap(s, sid))
    if (cid) set((s) => trackSteer(s, sid, cid, { text: e.body }))
    refreshConversations(get, sid)
  },

  'message.sent': (set, get, e) => {
    const sid = e.sessionId
    const send = {
      sendId: e.sendId,
      targetTitle: e.targetTitle,
      outcome: e.outcome,
      at: Date.now(),
      trusted: e.trusted,
      relation: e.relation
    }
    const items = get().threads[sid] ?? []
    const card = e.late ? undefined : openSendCard(items, e.title)
    const record: ThreadItem = card ? { ...card, send } : { id: nextId(), role: 'sent', ...send, title: e.title }
    const rest = card ? items.filter((it) => it !== card) : items
    set((s) => ({ threads: { ...s.threads, [sid]: placeSendRecord(rest, record, e.targetTitle) } }))
    refreshConversations(get, sid)
  },

  'message.blocked': (set, _get, e) => {
    const sid = e.sessionId
    log.warn('message.blocked', { sid, targetTitle: e.targetTitle })
    const record: ThreadItem = { id: nextId(), role: 'blocked', targetTitle: e.targetTitle, body: e.body }
    set((s) => ({ threads: { ...s.threads, [sid]: placeSendRecord(s.threads[sid] ?? [], record, e.targetTitle) } }))
  },

  'message.declined': (set, get, e) => {
    const sid = e.sessionId
    log.warn('message.declined', { sid, sendId: e.sendId })
    set((s) => ({
      threads: {
        ...s.threads,
        [sid]: (s.threads[sid] ?? []).map((it) =>
          it.role === 'sent' && it.sendId === e.sendId
            ? { ...it, declined: true }
            : it.role === 'action' && it.send?.sendId === e.sendId
              ? { ...it, send: { ...it.send, declined: true } }
              : it
        )
      }
    }))
    refreshConversations(get, sid)
  },

  'message.disambiguate': (set, _get, e) => {
    const sid = e.sessionId
    log('message.disambiguate', { sid, requestId: e.requestId, candidates: e.candidates.length })
    appendItem(set, sid, {
      id: nextId(),
      role: 'disambiguate',
      requestId: e.requestId,
      query: e.query,
      candidates: e.candidates,
      ...(e.unmatched ? { unmatched: true as const } : {}),
      status: 'pending'
    })
  },

  'message.confirm': (set, _get, e) => {
    const sid = e.sessionId
    log('message.confirm', { sid, requestId: e.requestId, targetTitle: e.targetTitle })
    appendItem(set, sid, {
      id: nextId(),
      role: 'confirm',
      requestId: e.requestId,
      targetTitle: e.targetTitle,
      projectId: e.projectId,
      projectName: e.projectName,
      body: e.body,
      title: e.title,
      needsResponse: e.needsResponse,
      checkIn: e.checkIn,
      mentioned: e.mentioned,
      delivery: e.delivery,
      status: 'pending'
    })
  },

  'sendTrust.changed': (set, _get, e) => {
    const sid = e.sessionId
    set((s) => ({
      sendTrust: { ...s.sendTrust, [sid]: { all: e.all, targets: e.targets } }
    }))
  }
}
