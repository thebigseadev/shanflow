// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CollectionName, ValueName } from '../store'

export class ChangedRows {
  public readonly rows = new Map<CollectionName, Set<string>>()
  public readonly values = new Set<ValueName>()

  public get isEmpty(): boolean {
    return this.rows.size === 0 && this.values.size === 0
  }

  public addRows(collection: CollectionName, keys: Iterable<string>): void {
    for (const key of keys) {
      const known = this.rows.get(collection)
      if (known) known.add(key)
      else this.rows.set(collection, new Set([key]))
    }
  }

  public describe(): string {
    const rows = [...this.rows].map(([collection, keys]) => `${collection} ${[...keys].join(', ')}`)
    return [...rows, ...this.values].join('; ')
  }
}
