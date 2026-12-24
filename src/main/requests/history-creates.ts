// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HistoryItem } from '@shared/protocol'
import { creates } from './create-watch'
import { requestLinks, type Made } from './created-links'

export function historyCreates(items: readonly HistoryItem[], from: number): Made[] {
  let at = from
  return items.flatMap((item): Made[] => {
    if ('at' in item && item.at) at = item.at
    if (item.kind !== 'action' || at < from || item.card.status !== 'done' || !creates(item.card)) return []
    return requestLinks(item.output).map((url) => ({ url, at }))
  })
}
