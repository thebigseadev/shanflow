// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardItem } from '@shared/protocol'
import { boardItemRow, type BoardItemRow } from './rows'

export type SavedItems = ReadonlyMap<string, BoardItemRow>

function places(items: readonly BoardItem[], saved: SavedItems): number[] {
  let below = [...saved.values()].reduce((top, { position }) => Math.max(top, position + 1), items.length)
  return items
    .toReversed()
    .map(({ id }) => (below = Math.min(saved.get(id)?.position ?? below, below - 1)))
    .reverse()
}

export function changedItems(projectId: string, items: readonly BoardItem[], saved: SavedItems): BoardItemRow[] {
  const at = places(items, saved)
  const rows = items.map((item, index) => boardItemRow(projectId, item, at[index]!))
  return rows.filter(({ item_id, position, data }) => {
    const before = saved.get(item_id)
    return before?.data !== data || before.position !== position
  })
}

export function deletedItems(items: readonly BoardItem[], saved: SavedItems): string[] {
  const shown = new Set(items.map(({ id }) => id))
  return [...saved.keys()].filter((id) => !shown.has(id))
}
