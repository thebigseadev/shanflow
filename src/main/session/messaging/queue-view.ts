// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { QueueItemView } from '@shared/protocol'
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
  ...(o.images?.length || o.pageNotes?.images.length ? { hasImages: true } : {}),
  ...(o.files?.length ? { hasFiles: true } : {}),
  ...(o.pageNotes ? { hasNotes: true } : {})
})
