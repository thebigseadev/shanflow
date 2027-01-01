// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface SavedRows<T> {
  all(): T[]
  put(key: string, row: T): void
  delete(key: string): void
}
