// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { without } from '../session-sweep'
import { userBubble } from '../steer-state'
import { trace } from '../../components/lib/trace'
import { refreshConversations } from './messaging'
import { ownText, showUserRow } from './user-row'
import type { EventHandlers } from './kit'

const log = trace('store')

export const promptEchoEvents: EventHandlers<'prompt.sent'> = {
  'prompt.sent': (set, get, e) => {
    const sid = e.sessionId
    if (get().releasedPrompt[sid]?.id === e.clientMsgId) set((s) => ({ releasedPrompt: without(s.releasedPrompt, sid) }))
    const s = get()
    if (s.threads[sid] === undefined) return
    const known =
      s.threads[sid]?.some((it) => it.id === e.clientMsgId) ||
      !!s.steerPayloads[sid]?.[e.clientMsgId] ||
      !!s.queuedPayloads[sid]?.[e.clientMsgId]
    if (known || e.receipt === 'queued') return
    log('prompt.sent', { sid, clientMsgId: e.clientMsgId, receipt: e.receipt })
    const steer = e.receipt === 'steered'
    const { images } = e
    const { text, terminalOutput } = ownText(e.text)
    showUserRow(set, get, sid, { row: userBubble(e.clientMsgId, { text, images, terminalOutput }, steer), steer: steer ? { text: e.text, images } : undefined })
    if (!steer) get().adoptTitleFromPrompt(sid, text)
    refreshConversations(get, sid)
  }
}
