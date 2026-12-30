// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, PromptAttachments, QueueItemView } from '@shared/protocol'
import { bareCommand } from '@shared/slash-commands'
import type { OwnQueued, QueuedMessage, QueuedRow } from '../../ports'

export type { OwnQueued, QueuedMessage, QueuedRow } from '../../ports'

export function queueRows(inbound: QueuedMessage[], own: OwnQueued[]): QueuedRow[] {
  const rows: QueuedRow[] = [
    ...inbound.map((item) => ({ kind: 'inbound' as const, item })),
    ...own.map((item) => ({ kind: 'own' as const, item }))
  ]
  return rows.sort((a, b) => a.item.seq - b.item.seq)
}

export const queueSnapshot = (rows: QueuedRow[]): QueueItemView[] =>
  rows.map((row) => (row.kind === 'own' ? ownView(row.item) : inboundView(row.item)))

const inboundView = (m: QueuedMessage): QueueItemView => ({
  id: m.sendId,
  kind: 'inbound',
  text: m.text,
  from: m.from,
  ...(m.title !== undefined ? { title: m.title } : {})
})

const ownView = (o: OwnQueued): QueueItemView => ({
  id: o.clientMsgId,
  kind: 'own',
  text: o.text,
  ...(o.mention !== undefined ? { mention: o.mention } : {}),
  ...(imageCount(o).imageCount ? { hasImages: true, ...imageCount(o) } : {}),
  ...(o.files?.length ? { hasFiles: true } : {}),
  ...(o.pageNotes ? { hasNotes: true } : {})
})

export function imageCount(a: Pick<PromptAttachments, 'images' | 'pageNotes'> | undefined): { imageCount?: number } {
  const n = (a?.images?.length ?? 0) + (a?.pageNotes?.images.length ?? 0)
  return n ? { imageCount: n } : {}
}

export function ownInjected(sessionId: string, own: OwnQueued, steer: boolean): Extract<AgentEvent, { type: 'queue.injected' }> {
  const command = bareCommand(own.text)
  return {
    type: 'queue.injected',
    sessionId,
    clientMsgId: own.clientMsgId,
    text: own.text,
    ...(steer ? { steer: true } : {}),
    ...(command ? { command } : {}),
    ...(own.answer ? { answer: own.answer } : {}),
    ...imageCount(own),
    ...(own.restored || own.fromPhone ? { attachments: { images: own.images, files: own.files, pageNotes: own.pageNotes } } : {})
  }
}
