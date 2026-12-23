// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export function readRecord<T extends object>(key: string): Partial<T> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    return v && typeof v === 'object' ? (v as Partial<T>) : {}
  } catch {
    return {}
  }
}
